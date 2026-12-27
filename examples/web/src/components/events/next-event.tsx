import { useState } from "react"
import {
  CalendarIcon,
  CheckIcon,
  ChevronDownIcon,
  CircleHelpIcon,
  XIcon,
} from "lucide-react"
import type { AutomergeUrl } from "zerno-core"
import { useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { Button } from "@/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { useOpenEvent } from "@/hooks/messages"
import {
  comingEvents,
  type ChannelContent,
  type ComingEvent,
  type ZernoAnswer,
  type ZernoEvent,
} from "@/service"
import { formatWhen } from "@/utilities"
import { cn } from "cn"

const MINE = {
  going: { icon: CheckIcon, label: "You're going" },
  maybe: { icon: CircleHelpIcon, label: "You may come" },
  no: { icon: XIcon, label: "You can't come" },
} satisfies Record<ZernoAnswer, unknown>

export interface NextEventProps {
  channelUrl: AutomergeUrl
  notes: ChannelContent["notes"]
}

/** What comes next in the channel, over the chat until that day is over */
export function NextEvent({ channelUrl, notes }: NextEventProps) {
  const openEvent = useOpenEvent()
  const [isOpen, setIsOpen] = useState(false)
  const events = comingEvents(notes)
  if (events.length === 0) return null

  const show = (eventUrl: AutomergeUrl) => {
    setIsOpen(false)
    openEvent(channelUrl, eventUrl)
  }

  return (
    <div className="flex h-9 shrink-0 border-b bg-muted/40">
      <EventRow {...events[0]} onOpen={show} className="flex-1 md:pl-6" />
      {events.length > 1 && (
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="ghost"
              aria-label={`All ${events.length} events`}
              className="h-full shrink-0 rounded-none px-3 text-muted-foreground tabular-nums md:pr-6"
            >
              {events.length - 1} more
              <ChevronDownIcon />
            </Button>
          </PopoverTrigger>
          <PopoverContent
            align="end"
            collisionPadding={8}
            aria-label="Events"
            className="max-h-[min(24rem,60dvh)] w-[min(24rem,calc(100vw-1rem))] gap-0 overflow-y-auto p-1"
          >
            {events.map((event) => (
              <EventRow
                key={event.eventUrl}
                {...event}
                onOpen={show}
                className="h-10 shrink-0 rounded-md"
              />
            ))}
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}

interface EventRowProps extends ComingEvent {
  onOpen: (eventUrl: AutomergeUrl) => void
  className?: string
}

function EventRow({ eventUrl, when, onOpen, className }: EventRowProps) {
  const { account } = useAppContext()
  const [event] = useDocument<ZernoEvent>(eventUrl, { suspense: false })
  const answer = event?.answers[account]
  const mine = answer && MINE[answer]

  return (
    <button
      type="button"
      aria-label={`Show event: ${event?.title ?? "Loading"}, ${formatWhen(when)}`}
      onClick={() => onOpen(eventUrl)}
      className={cn(
        "flex min-w-0 cursor-pointer items-center gap-2 px-3 text-left text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset",
        className
      )}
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
