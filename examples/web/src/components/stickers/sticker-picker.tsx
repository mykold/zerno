import { useEffect, useRef, useState } from "react"
import {
  PlusIcon,
  SendHorizontalIcon,
  StickerIcon,
  Undo2Icon,
} from "lucide-react"
import { toast } from "sonner"
import { useDocSelector, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { ActionIcon, type MenuAction } from "@/components/action-sheet"
import { EmojiText } from "@/components/emoji"
import { PictureEditor } from "@/components/picture-editor"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { ScrollArea } from "@/components/ui/scroll-area"
import { useIsTouch } from "@/hooks/browser"
import { useSavedUrl } from "@/hooks/channels"
import {
  useChannelStickers,
  useMyStickers,
  useToggleMySticker,
  type UnsentSticker,
} from "@/hooks/stickers"
import { chooseMetadata } from "@/lib/metadata"
import { prepareFile } from "@/lib/prepare-file"
import type { ZernoChannel, ZernoStickerFile, ZernoUnsentFile } from "@/service"
import { UnsentPicture } from "./sticker"
import {
  loadZernoSticker,
  ZERNO_STICKERS,
  type ZernoSticker,
} from "./zerno-stickers"

// The panel stays this long after a click, for the second one
const DOUBLE_CLICK_MS = 300

export interface StickerPickerProps {
  channel: DocHandle<ZernoChannel>
  onPick: (sticker: UnsentSticker) => void
  /** Picked with a double click, to go out at once */
  onSend: (sticker: UnsentSticker) => void
  onClose: () => void
}

// Lazy-loaded with the pictures that come with the app
export default function StickerPicker({
  channel,
  onPick,
  onSend,
  onClose,
}: StickerPickerProps) {
  const { service, account: author } = useAppContext()
  const isTouch = useIsTouch()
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

  const clicked = useRef<{ hash: string; timer: number }>(undefined)
  useEffect(() => () => clearTimeout(clicked.current?.timer), [])

  const send = (sticker: UnsentSticker) => {
    onSend(sticker)
    onClose()
  }
  const pick = (sticker: UnsentSticker, isKeyboard: boolean) => {
    const { hash } = sticker
    const isSecond = clicked.current?.hash === hash
    clearTimeout(clicked.current?.timer)
    if (isSecond) {
      send(sticker)
      return
    }
    onPick(sticker)
    if (isKeyboard) {
      onClose()
      return
    }
    clicked.current = { hash, timer: setTimeout(onClose, DOUBLE_CLICK_MS) }
  }

  const ofFile = (file: ZernoStickerFile, isHere: boolean): UnsentSticker => ({
    hash: file.sticker,
    picture: file,
    load: async () => {
      // An object of one document cannot be put into another
      if (isHere) return structuredClone(file)
      return await service.stickers.copyTo({ channel, author, file })
    },
  })
  const ofZerno = (sticker: ZernoSticker): UnsentSticker => ({
    hash: sticker.hash,
    picture: sticker.src,
    load: async () => {
      const file = await loadZernoSticker(sticker)
      return await service.stickers.save({ channel, author, file })
    },
  })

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
    showUndoToast({
      title: `Removed from #${channelName}`,
      onUndo: () => service.stickers.offer(removed),
    })
  }

  return (
    <div className="flex h-84 w-72 flex-col">
      <ScrollArea className="min-h-0 flex-1">
        <Section title="My stickers">
          {mine.map((file) => (
            <StickerButton
              key={file.sticker}
              // Their bytes are in Saved
              sticker={ofFile(file, isSaved)}
              onPick={pick}
              onSend={send}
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
                  sticker={ofFile(file, true)}
                  onPick={pick}
                  onSend={send}
                  actions={actions}
                />
              )
            })}
          </Section>
        )}
        <Section title="Zerno">
          {ZERNO_STICKERS.map((sticker) => (
            <StickerButton
              key={sticker.name}
              name={sticker.name}
              sticker={ofZerno(sticker)}
              onPick={pick}
              onSend={send}
            />
          ))}
        </Section>
      </ScrollArea>
      <p className="pt-1.5 text-center text-xs text-muted-foreground">
        {isTouch ? "Double-tap" : "Double-click"} to send at once
      </p>
    </div>
  )
}

// MARK: Its parts

const CELL =
  "aspect-square touch-manipulation cursor-pointer rounded-lg p-1.5 outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"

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
  sticker: UnsentSticker
  name?: string
  onPick: (sticker: UnsentSticker, isKeyboard: boolean) => void
  onSend: (sticker: UnsentSticker) => void
  /** What else its menu has */
  actions?: MenuAction[]
}

function StickerButton({
  sticker,
  name = "sticker",
  onPick,
  onSend,
  actions = [],
}: StickerButtonProps) {
  const menu: MenuAction[] = [
    {
      label: "Send at once",
      icon: SendHorizontalIcon,
      onSelect: () => onSend(sticker),
    },
    ...actions,
  ]

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Pick ${name}`}
          // A click from the keyboard counts none
          onClick={(e) => onPick(sticker, e.detail === 0)}
          className={CELL}
        >
          <UnsentPicture picture={sticker.picture} />
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent>
        {menu.map((action) => (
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
  const { service, workspace } = useAppContext()
  const inputRef = useRef<HTMLInputElement>(null)
  const [file, setFile] = useState<ZernoUnsentFile>()

  const prepare = async (original: File) => {
    const prepared = await prepareFile(original)
    if (prepared.photo) setFile(prepared)
    else toast.error(`${original.name} is not a picture that opens here`)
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
      {file && (
        <PictureEditor
          file={file}
          kind="sticker"
          onDone={(sticker) =>
            service.stickers.keep({
              workspace,
              file: chooseMetadata(sticker, false),
            })
          }
          onClose={() => setFile(undefined)}
        />
      )}
    </>
  )
}
