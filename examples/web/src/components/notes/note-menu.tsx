import {
  CopyIcon,
  CopyPlusIcon,
  EllipsisIcon,
  LinkIcon,
  MessageSquareShareIcon,
  PinIcon,
  PinOffIcon,
  Trash2Icon,
} from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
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
import type { ZernoChannel, ZernoNote, ZernoNoteInfo } from "@/service"

export interface NoteMenuProps {
  channel: DocHandle<ZernoChannel>
  url: AutomergeUrl
  info: ZernoNoteInfo
  note: ZernoNote
  canWrite: boolean
  className?: string
}

export function NoteMenu({
  channel,
  url,
  info,
  note,
  canWrite,
  className,
}: NoteMenuProps) {
  const { service, account } = useAppContext()
  const { notes } = service
  const { view, open } = useNotesView()
  const title = note.title || "Untitled"

  const run = async (what: string, action: () => Promise<void>) => {
    try {
      await action()
    } catch (e) {
      toast.error(`Could not ${what}`, { description: (e as Error).message })
    }
  }

  const copy = () =>
    run("copy the note", async () => {
      const parts = [note.title, note.text].filter((part) => part !== "")
      await navigator.clipboard.writeText(parts.join("\n\n"))
      toast.success("Note copied")
    })

  const link = channelLink({ channel: channel.url, note: url })

  const copyLink = () =>
    run("copy the link", async () => {
      await navigator.clipboard.writeText(link)
      toast.success("Link copied")
    })

  const share = () =>
    run("share the note", async () => {
      await service.messages.send({ channel, author: account, content: link })
      toast.success("Shared in the chat")
    })

  const duplicate = () =>
    run("duplicate the note", async () => {
      const copy = await notes.create({
        channel,
        author: account,
        note: { title: `${title} (copy)`, text: note.text },
      })
      open(copy)
    })

  const pin = () =>
    run("pin the note", () =>
      notes.pin({ channel, note: url, pinned: !info.pinned })
    )

  const remove = () =>
    run("delete the note", async () => {
      if (view !== "list") open("list")
      await notes.remove({ channel, note: url })
      const undo = () =>
        run("bring the note back", () =>
          notes.bringBack({ channel, note: url })
        )
      toast(`Deleted "${title}"`, { action: { label: "Undo", onClick: undo } })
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
        {canWrite && (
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
            <DropdownMenuItem onSelect={duplicate}>
              <CopyPlusIcon />
              Duplicate
            </DropdownMenuItem>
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
