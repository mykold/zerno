import { ListTodoIcon } from "lucide-react"
import { useDocSelector, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { EventCard } from "@/components/events/event-card"
import { MessageLink } from "@/components/message-link"
import { NoteIcon } from "@/components/notes/note-icon"
import { channelLink, type NoteLink } from "@/lib/channel-link"
import {
  noteSummary,
  type ZernoChannel,
  type ZernoNote,
  type ZernoShared,
} from "@/service"

export interface NoteCardProps {
  link: NoteLink
}

/** A note shared in a message, as it is now */
export function NoteCard({ link }: NoteCardProps) {
  const { workspace } = useAppContext()
  const href = channelLink({
    channelUrl: link.channelUrl,
    notes: link.noteUrl,
  })
  const isMine = useDocSelector(workspace, (d) =>
    d.channelUrls.includes(link.channelUrl)
  )
  if (!isMine) return <MessageLink href={href}>{href}</MessageLink>
  return <OpenCard link={link} href={href} />
}

// Always the same size, so the chat does not jump when the note comes
function OpenCard({ link, href }: NoteCardProps & { href: string }) {
  const [channel] = useDocument<ZernoChannel>(link.channelUrl, {
    suspense: false,
  })
  const [shared] = useDocument<ZernoShared>(channel?.shared, {
    suspense: false,
  })
  const info = shared?.notes[link.noteUrl]
  const isGone = !!shared && (!info || !!info.removed)
  const [note] = useDocument<ZernoNote>(
    info && !isGone ? link.noteUrl : undefined,
    { suspense: false }
  )
  const { done, tasks, start } = noteSummary(note ?? { title: "", text: "" })
  const what = info?.kind ?? "note"
  let title = "Loading"
  if (isGone) title = `Deleted ${what}`
  else if (note) title = note.title || "Untitled"

  if (info?.when && !isGone) {
    return (
      <EventCard
        channelUrl={link.channelUrl}
        eventUrl={link.noteUrl}
        info={info}
        when={info.when}
      />
    )
  }
  return (
    <MessageLink
      href={href}
      className="flex h-13 w-64 max-w-full items-center gap-2.5 no-underline"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/8 text-muted-foreground">
        {what === "note" && tasks > 0 ? (
          <ListTodoIcon className="size-5" />
        ) : (
          <NoteIcon kind={what} className="size-5" />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          <EmojiText text={title} />
        </span>
        {tasks > 0 ? (
          <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
            <span className="h-1 flex-1 overflow-hidden rounded-full bg-foreground/15">
              <span
                className="block h-full rounded-full bg-foreground/70"
                style={{ width: `${(100 * done) / tasks}%` }}
              />
            </span>
            {done} of {tasks} done
          </span>
        ) : (
          <span className="block truncate text-xs text-muted-foreground">
            {isGone
              ? "It is no longer in the channel"
              : start || (what === "board" ? "No cards yet" : "Note")}
          </span>
        )}
      </span>
    </MessageLink>
  )
}
