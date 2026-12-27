import { ChevronLeftIcon, Undo2Icon } from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import { useDocument, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import { useNotesView } from "@/hooks/navigation"
import {
  removedNotes,
  type ChannelContent,
  type ZernoChannel,
  type ZernoNote,
} from "@/service"
import { Happened } from "@/components/happened"

export interface DeletedNotesProps {
  channel: DocHandle<ZernoChannel>
  notes: ChannelContent["notes"]
  canWrite: boolean
}

export function DeletedNotes({ channel, notes, canWrite }: DeletedNotesProps) {
  const { open } = useNotesView()
  const noteUrls = removedNotes(notes)

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <Button
          variant="ghost"
          size="sm"
          className="text-muted-foreground"
          onClick={() => open("list")}
        >
          <ChevronLeftIcon />
          All pages
        </Button>
        <h2 className="flex-1 text-sm font-semibold">Recently deleted</h2>
      </header>
      <p className="px-4 py-3 text-sm text-muted-foreground">
        Kept for 30 days, then each device erases its copy.
      </p>
      <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {noteUrls.map((noteUrl) => (
          <DeletedNote
            key={noteUrl}
            channel={channel}
            noteUrl={noteUrl}
            removed={notes[noteUrl].removed!}
            canWrite={canWrite}
          />
        ))}
      </ul>
    </>
  )
}

interface DeletedNoteProps {
  channel: DocHandle<ZernoChannel>
  noteUrl: AutomergeUrl
  removed: number
  canWrite: boolean
}

function DeletedNote({
  channel,
  noteUrl,
  removed,
  canWrite,
}: DeletedNoteProps) {
  const { service } = useAppContext()
  const [note] = useDocument<ZernoNote>(noteUrl, { suspense: false })
  const title = note ? note.title || "Untitled" : "Loading"

  const bringBack = async () => {
    try {
      await service.notes.bringBack({ channel, noteUrl })
    } catch (e) {
      toast.error("Could not bring it back", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <li className="flex items-center gap-2 rounded-lg p-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          <EmojiText text={title} />
        </p>
        <p className="truncate text-xs text-muted-foreground">
          <Happened what="Deleted" at={removed} />
        </p>
      </div>
      {canWrite && (
        <Button
          variant="outline"
          size="sm"
          aria-label={`Bring back ${title}`}
          onClick={bringBack}
        >
          <Undo2Icon />
          Bring back
        </Button>
      )}
    </li>
  )
}
