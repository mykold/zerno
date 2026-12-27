import { useEffect, useRef, useState } from "react"
import { PlusIcon, StickerIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"
import { useDocSelector, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { ActionIcon, type MenuAction } from "@/components/action-sheet"
import { EmojiText } from "@/components/emoji"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { UNDO_MS, useSavedUrl } from "@/hooks/channels"
import {
  useChannelStickers,
  useMyStickers,
  useToggleMySticker,
} from "@/hooks/stickers"
import { prepareSticker } from "@/lib/prepare-file"
import type {
  ZernoChannel,
  ZernoFile,
  ZernoStickerFile,
  ZernoUnsentFile,
} from "@/service"
import { NewStickerDialog } from "./new-sticker-dialog"
import { Sticker } from "./sticker"
import { loadZernoSticker, ZERNO_STICKERS } from "./zerno-stickers"

/** Gets a function: the sticker may have to be stored in the channel first */
export type PickSticker = (load: () => Promise<ZernoFile>) => void

export interface StickerPickerProps {
  channel: DocHandle<ZernoChannel>
  onPick: PickSticker
}

// Lazy-loaded with the pictures that come with the app
export default function StickerPicker({ channel, onPick }: StickerPickerProps) {
  const { service, account: author } = useAppContext()
  const channelName = useDocSelector(channel, (d) => d.name)
  const isSaved = useSavedUrl() === channel.url
  const mine = useMyStickers()
  const toggleMine = useToggleMySticker()
  const ofChannel = useChannelStickers(channel.url) ?? []
  // Without those that the other sections have
  const others = ofChannel.filter(
    ({ file }) =>
      !mine.some(({ sticker }) => sticker === file.sticker) &&
      !ZERNO_STICKERS.some(({ hash }) => hash === file.sticker)
  )

  // An object of one document cannot be put into another
  const pickHere = (file: ZernoFile) =>
    onPick(async () => structuredClone(file))
  const pickMine = (file: ZernoFile) => {
    // Their bytes are in Saved
    if (isSaved) pickHere(file)
    else onPick(() => service.stickers.copyTo({ channel, author, file }))
  }

  const withdraw = async (file: ZernoStickerFile) => {
    const removed = structuredClone(file)
    const { sticker } = removed
    try {
      await service.stickers.withdraw({ channel, author, sticker })
    } catch (e) {
      toast.error("Could not remove the sticker", {
        description: (e as Error).message,
      })
      return
    }
    toast(`Removed from #${channelName}`, {
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => service.stickers.offer(removed),
      },
    })
  }

  return (
    <ScrollArea className="h-84 w-72">
      <Section title="My stickers">
        {mine.map((file) => (
          <StickerButton
            key={file.sticker}
            file={file}
            onPick={() => pickMine(file)}
            actions={[
              {
                label: "Remove from my stickers",
                icon: StickerIcon,
                onSelect: () => toggleMine(file),
              },
            ]}
          />
        ))}
        <AddButton />
      </Section>
      {!isSaved && others.length > 0 && (
        <Section title={<EmojiText text={`From #${channelName}`} />}>
          {others.map(({ file, isOwn }) => {
            const actions: MenuAction[] = [
              {
                label: "Add to my stickers",
                icon: StickerIcon,
                onSelect: () => toggleMine(file),
              },
            ]
            if (isOwn) {
              actions.push({
                label: `Remove from #${channelName}`,
                icon: Undo2Icon,
                onSelect: () => withdraw(file),
              })
            }
            return (
              <StickerButton
                key={file.sticker}
                file={file}
                onPick={() => pickHere(file)}
                actions={actions}
              />
            )
          })}
        </Section>
      )}
      <Section title="Zerno">
        {ZERNO_STICKERS.map((sticker) => (
          <button
            key={sticker.name}
            type="button"
            aria-label={`Send ${sticker.name}`}
            onClick={() =>
              onPick(async () => {
                const file = await loadZernoSticker(sticker)
                return await service.stickers.save({ channel, author, file })
              })
            }
            className={CELL}
          >
            <img
              src={sticker.src}
              alt=""
              draggable={false}
              className="size-full object-contain"
            />
          </button>
        ))}
      </Section>
    </ScrollArea>
  )
}

// MARK: Its parts

const CELL =
  "aspect-square cursor-pointer rounded-lg p-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"

interface SectionProps {
  title: React.ReactNode
  children: React.ReactNode
}

function Section({ title, children }: SectionProps) {
  return (
    <section className="pr-2">
      <h3 className="truncate py-1.5 text-xs font-medium text-muted-foreground">
        {title}
      </h3>
      <div className="grid grid-cols-4 gap-1">{children}</div>
    </section>
  )
}

interface StickerButtonProps {
  file: ZernoStickerFile
  onPick: () => void
  actions: MenuAction[]
}

function StickerButton({ file, onPick, actions }: StickerButtonProps) {
  const { files } = useAppContext().service
  // Its list is here already, the limit for loading has nothing to save
  useEffect(() => files.request(file), [files, file])

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          aria-label="Send sticker"
          onClick={onPick}
          className={CELL}
        >
          <Sticker file={file} />
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {actions.map((action) => (
          <ContextMenuItem key={action.label} onSelect={action.onSelect}>
            <ActionIcon action={action} />
            {action.label}
          </ContextMenuItem>
        ))}
      </ContextMenuContent>
    </ContextMenu>
  )
}

function AddButton() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<ZernoUnsentFile>()

  const prepare = async (original: File) => {
    try {
      setFile(await prepareSticker(original))
    } catch {
      toast.error(`${original.name} is not a picture that opens here`)
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          const original = e.target.files?.[0]
          if (original) prepare(original)
          // Picking the same file again is a change too
          e.target.value = ""
        }}
      />
      <button
        type="button"
        aria-label="Add sticker"
        title="Add sticker"
        onClick={() => inputRef.current!.click()}
        className="grid aspect-square cursor-pointer place-items-center rounded-lg border border-dashed text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <PlusIcon className="size-5" />
      </button>
      <NewStickerDialog file={file} onClose={() => setFile(undefined)} />
    </>
  )
}
