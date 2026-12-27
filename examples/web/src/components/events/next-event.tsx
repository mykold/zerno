import { CalendarIcon, CheckIcon, CircleHelpIcon, XIcon } from "lucide-react"
import { useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { useNotesView } from "@/hooks/navigation"
import {
  nextEvent,
  type ChannelContent,
  type ZernoAnswer,
  type ZernoEvent,
} from "@/service"
import { formatWhen } from "@/utilities"

const MINE = {
  going: { icon: CheckIcon, label: "You're going" },
  maybe: { icon: CircleHelpIcon, label: "You may come" },
  no: { icon: XIcon, label: "You can't come" },
} satisfies Record<ZernoAnswer, unknown>

/** What comes next in the channel, over the chat until that day is over */
export function NextEvent({ notes }: { notes: ChannelContent["notes"] }) {
  const { account } = useAppContext()
  const { view, open, close } = useNotesView()
  const next = nextEvent(notes)
  const [event] = useDocument<ZernoEvent>(next?.eventUrl, { suspense: false })
  if (!next) return null

  const { eventUrl, when } = next
  const isOpen = view === eventUrl
  const answer = event?.answers[account]
  const mine = answer && MINE[answer]

  return (
    <button
      type="button"
      aria-label={`${isOpen ? "Close" : "Open"} event: ${event?.title ?? "Loading"}, ${formatWhen(when)}`}
      aria-expanded={isOpen}
      onClick={() => (isOpen ? close() : open(eventUrl))}
      className="flex h-9 shrink-0 cursor-pointer items-center gap-2 border-b bg-muted/40 px-3 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset md:px-6"
    >
      <CalendarIcon className="size-4 shrink-0 text-muted-foreground" />
      <span className="shrink-0 font-medium tabular-nums">
        {formatWhen(when)}
      </span>
      <span className="min-w-0 flex-1 truncate text-muted-foreground">
        <EmojiText text={event?.title ?? ""} />
      </span>
      {mine && (
        <span title={mine.label} className="shrink-0 text-muted-foreground">
          <mine.icon className="size-4" />
          <span className="sr-only">{mine.label}</span>
        </span>
      )}
    </button>
  )
}
