import { useState } from "react"
import { ClockIcon, MapPinIcon, PencilIcon } from "lucide-react"
import type { AutomergeUrl } from "zerno-core"
import { useDocHandle, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { AccountName } from "@/components/account-name"
import { EmojiText } from "@/components/emoji"
import { EventDialog } from "@/components/events/event-dialog"
import { MessageLink } from "@/components/message-link"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useCanWrite } from "@/hooks/channels"
import { channelLink } from "@/lib/channel-link"
import { runChange } from "@/lib/run-change"
import {
  isOver,
  startOf,
  type EventDetails,
  type ZernoAnswer,
  type ZernoChannel,
  type ZernoEvent,
  type ZernoWhen,
} from "@/service"
import { formatWhen } from "@/utilities"

const ANSWERS: { answer: ZernoAnswer; label: string; count: string }[] = [
  { answer: "going", label: "Going", count: "going" },
  { answer: "maybe", label: "Maybe", count: "maybe" },
  { answer: "no", label: "Can't", count: "can't" },
]
const SHOWN_FACES = 5

const month = new Intl.DateTimeFormat("en", { month: "short" })

export interface EventCardProps {
  channelUrl: AutomergeUrl
  eventUrl: AutomergeUrl
  when: ZernoWhen
}

/** An event as it is now. Its size stays the same while the event loads */
export function EventCard({ channelUrl, eventUrl, when }: EventCardProps) {
  const { service, account } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })
  const event = useDocHandle<ZernoEvent>(eventUrl, { suspense: false })
  const [doc] = useDocument<ZernoEvent>(eventUrl, { suspense: false })
  const canWrite = useCanWrite(channelUrl)
  const [isEditing, setIsEditing] = useState(false)
  const start = startOf(when)
  const answers = doc?.answers ?? {}
  const canAnswer = canWrite && !!event && !isOver(when)

  const answer = (answer: ZernoAnswer) =>
    runChange("answer", () =>
      service.events.answer({ event: event!, account, answer })
    )

  const save = async (details: EventDetails) => {
    let isSaved = false
    await runChange("save the event", async () => {
      await service.events.edit({
        channel: channel!,
        eventUrl,
        author: account,
        details,
      })
      isSaved = true
    })
    return isSaved
  }

  return (
    <div role="group" aria-label="Event" className="w-72 max-w-full py-1">
      <div className="flex items-start gap-2.5">
        <span className="grid size-11 shrink-0 place-content-center rounded-lg bg-foreground/8 text-center">
          <span className="text-xs leading-none text-muted-foreground">
            {month.format(start)}
          </span>
          <span className="mt-1 text-base leading-none font-semibold tabular-nums">
            {start.getDate()}
          </span>
        </span>
        <div className="min-w-0 flex-1 text-sm">
          <MessageLink
            href={channelLink({ channelUrl, notes: eventUrl })}
            className="block font-medium wrap-break-word no-underline hover:underline"
          >
            <EmojiText text={doc ? doc.title || "Untitled" : "Loading"} />
          </MessageLink>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
            <ClockIcon className="size-3.5 shrink-0" />
            {formatWhen(when, { long: true })}
          </p>
          {doc?.text && (
            <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
              <MapPinIcon className="mt-px size-3.5 shrink-0" />
              <span className="min-w-0 wrap-break-word">
                <EmojiText text={doc.text} />
              </span>
            </p>
          )}
        </div>
        {canWrite && channel && doc && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Edit event"
                className="-mt-0.5 -mr-1 text-muted-foreground"
                onClick={() => setIsEditing(true)}
              >
                <PencilIcon />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="text-xs">Edit event</TooltipContent>
          </Tooltip>
        )}
      </div>
      <div className="mt-2 flex gap-1.5">
        {ANSWERS.map(({ answer: option, label }) => {
          const isMine = answers[account] === option
          return (
            <Button
              key={option}
              size="sm"
              variant={isMine ? "default" : "outline"}
              aria-pressed={isMine}
              disabled={!canAnswer}
              className="flex-1"
              onClick={() => answer(option)}
            >
              {label}
            </Button>
          )
        })}
      </div>
      <Answers title={doc?.title ?? ""} answers={answers} />
      {doc && (
        <EventDialog
          open={isEditing}
          setOpen={setIsEditing}
          event={{ title: doc.title, place: doc.text, when }}
          onSave={save}
        />
      )}
    </div>
  )
}

// MARK: Answers

interface AnswersProps {
  title: string
  answers: ZernoEvent["answers"]
}

/** Who comes, pressing it tells the names */
function Answers({ title, answers }: AnswersProps) {
  const [isOpen, setIsOpen] = useState(false)

  const groups = ANSWERS.map((option) => ({ ...option, ids: [] as string[] }))
  for (const [id, answer] of Object.entries(answers)) {
    groups.find((group) => group.answer === answer)?.ids.push(id)
  }
  const answered = groups.filter(({ ids }) => ids.length > 0)
  const counts = answered.map(({ ids, count }) => `${ids.length} ${count}`)

  if (answered.length === 0) {
    return (
      <p className="mt-1.5 flex h-6 items-center text-xs text-muted-foreground">
        No answers yet
      </p>
    )
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        className="mt-1.5 flex h-6 max-w-full cursor-pointer items-center gap-2 rounded-md text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {groups[0].ids.length > 0 && (
          <span className="flex -space-x-1">
            {groups[0].ids.slice(0, SHOWN_FACES).map((id) => (
              <AccountAvatar key={id} id={id} className="size-5" />
            ))}
          </span>
        )}
        <span className="truncate tabular-nums">{counts.join(", ")}</span>
      </button>
      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[80dvh] overflow-y-auto">
          <DialogTitle>Answers</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            <EmojiText text={title} />
          </DialogDescription>
          {answered.map(({ answer, label, ids }) => (
            <section key={answer} className="min-w-0 space-y-2">
              <h3 className="flex justify-between text-sm font-medium">
                {label}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {ids.length}
                </span>
              </h3>
              <ul className="space-y-1.5">
                {ids.map((id) => (
                  <li key={id} className="flex items-center gap-2 text-sm">
                    <AccountAvatar id={id} className="size-6" />
                    <span className="min-w-0 truncate">
                      <AccountName id={id} />
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </DialogContent>
      </Dialog>
    </>
  )
}
