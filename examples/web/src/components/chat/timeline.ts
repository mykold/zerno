import { formatDay } from "@/utilities"
import type { ZernoMessage } from "@/service"
import { mentionsIn } from "@/lib/mentions"

const RUN_PAUSE_MS = 2 * 60_000

/**
 * One message plus everything about it that depends on its neighbours.
 * Virtuoso renders one item per entry, so a long run by a single author
 * never collapses into one unboundedly tall list item.
 */
export interface ChatTimelineEntry {
  message: ZernoMessage
  isOwn: boolean
  /** First message of a run: renders the avatar and the header */
  isAuthorLead: boolean
  /** Day label to render above the message, when the day changed */
  dateLabel?: string
  /** Trailing gap: inside a run by one author, or after that run ends */
  bottomSpacing: "compact" | "relaxed"
  /** Last message of a run, or followed by a pause: the one that shows the time */
  isRunTail: boolean
  /** Someone else's message that mentions you */
  isMention: boolean
  /** Oldest unread message from someone else: gets the divider */
  isFirstUnread: boolean
}

export function isUnread(
  message: ZernoMessage,
  account: string,
  readUntil: Record<string /* Account id */, number>
): boolean {
  return (
    message.author !== account &&
    message.clock > (readUntil[message.author] ?? 0)
  )
}

function dayKey(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function buildTimelineEntries(
  messages: ZernoMessage[],
  account: string,
  readUntil: Record<string /* Account id */, number>
): ChatTimelineEntry[] {
  const firstUnread = messages.find((message) =>
    isUnread(message, account, readUntil)
  )
  const days = messages.map((message) => dayKey(message.createdAt))

  const entries: ChatTimelineEntry[] = []
  for (const [index, message] of messages.entries()) {
    const previous = messages[index - 1]
    const next = messages[index + 1]
    const isOwn = message.author === account
    // A reply starts its own group, so its quote sits above the avatar
    const startsRun =
      previous?.author !== message.author ||
      days[index - 1] !== days[index] ||
      message.replyTo !== undefined
    const endsRun =
      next?.author !== message.author ||
      days[index + 1] !== days[index] ||
      next.replyTo !== undefined
    const isBeforePause =
      !!next && next.createdAt - message.createdAt > RUN_PAUSE_MS

    let dateLabel: string | undefined
    if (previous && days[index - 1] !== days[index]) {
      dateLabel = formatDay(message.createdAt)
    }

    entries.push({
      message,
      isOwn,
      isAuthorLead: startsRun,
      dateLabel,
      bottomSpacing: endsRun ? "relaxed" : "compact",
      isRunTail: endsRun || isBeforePause,
      isMention: !isOwn && mentionsIn(message).includes(account),
      isFirstUnread: message === firstUnread,
    })
  }
  return entries
}
