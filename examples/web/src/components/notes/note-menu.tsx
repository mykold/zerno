import {
  CopyIcon,
  CopyPlusIcon,
  EllipsisIcon,
  LinkIcon,
  MessageSquareShareIcon,
  PencilIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { showUndoToast } from "@/components/app-toast"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useNotesView } from "@/hooks/navigation"
import { channelLink } from "@/lib/channel-link"
import {
  noteText,
  type ZernoChannel,
  type ZernoNote,
  type ZernoNoteInfo,
} from "@/service"

export interface NoteMenuProps {
  channel: DocHandle<ZernoChannel>
  noteUrl: AutomergeUrl
  info: ZernoNoteInfo
  note: ZernoNote
  canWrite: boolean
  /** For what is not edited where it is shown */
  onEdit?: () => void
  className?: string
}

export function NoteMenu({
  channel,
  noteUrl,
  info,
  note,
  canWrite,
  onEdit,
  className,
}: NoteMenuProps) {
  const { service, account } = useAppContext()
  const { notes } = service
  const { view, open, close } = useNotesView()
  const title = note.title || "Untitled"
  const what = info.kind ?? "note"

  const run = async (what: string, action: () => Promise<void>) => {
    try {
      await action()
    } catch (e) {
      toast.error(`Could not ${what}`, { description: (e as Error).message })
    }
  }

  const copy = () =>
    run(`copy the ${what}`, async () => {
      await navigator.clipboard.writeText(noteText(note))
      toast.success("Text copied")
    })

  const link = channelLink({ channelUrl: channel.url, notes: noteUrl })

  const copyLink = () =>
    run("copy the link", async () => {
      await navigator.clipboard.writeText(link)
      toast.success("Link copied")
    })

  const share = () =>
    run(`share the ${what}`, async () => {
      await service.messages.send({ channel, author: account, content: link })
      toast.success("Shared in the chat")
    })

  const duplicate = () =>
    run(`duplicate the ${what}`, async () => {
      const copyUrl = await notes.create({
        channel,
        author: account,
        note: { ...note, title: `${title} (copy)` },
      })
      open(copyUrl)
    })

  const pin = () =>
    run(`pin the ${what}`, () =>
      notes.pin({ channel, noteUrl, pinned: !info.pinned })
    )

  const remove = () =>
    run(`delete the ${what}`, async () => {
      if (what !== "event" && view !== "list") open("list")
      else if (view === noteUrl) close()
      await notes.remove({ channel, noteUrl })
      const undo = () =>
        run(`bring the ${what} back`, () =>
          notes.bringBack({ channel, noteUrl })
        )
      showUndoToast({ title: `Deleted "${title}"`, onUndo: undo })
    })

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`More for ${title}`}
          className={className}
        >
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        {canWrite && onEdit && (
          <DropdownMenuItem onSelect={onEdit}>
            <PencilIcon />
            Edit
          </DropdownMenuItem>
        )}
        {canWrite && what !== "event" && (
          <DropdownMenuItem onSelect={pin}>
            {info.pinned ? <PinOffIcon /> : <PinIcon />}
            {info.pinned ? "Unpin" : "Pin"}
          </DropdownMenuItem>
        )}
        {canWrite && (
          <DropdownMenuItem onSelect={share}>
            <MessageSquareShareIcon />
            Share in chat
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={copyLink}>
          <LinkIcon />
          Copy link
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={copy}>
          <CopyIcon />
          Copy text
        </DropdownMenuItem>
        {canWrite && (
          <>
            {what !== "event" && (
              <DropdownMenuItem onSelect={duplicate}>
                <CopyPlusIcon />
                Duplicate
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={remove}>
              <Trash2Icon />
              Delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
