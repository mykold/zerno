import { formatDay } from "@/utilities"
import type { ZernoMessage } from "@/service"
import { mentions } from "@/components/mention"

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
  myId: string,
  readUntil: Record<string /* Identifier */, number>
): boolean {
  return (
    message.author !== myId &&
    message.createdAt > (readUntil[message.author] ?? 0)
  )
}

function dayKey(timestamp: number): number {
  const date = new Date(timestamp)
  date.setHours(0, 0, 0, 0)
  return date.getTime()
}

export function buildTimelineEntries(
  messages: ZernoMessage[],
  myId: string,
  readUntil: Record<string /* Identifier */, number>
): ChatTimelineEntry[] {
  const entries = new Array<ChatTimelineEntry>(messages.length)
  let previousDay = 0
  const firstUnread = messages.find(
    (message) => isUnread(message, myId, readUntil)
  )
  let day = messages.length > 0 ? dayKey(messages[0].createdAt) : 0

  for (let index = 0; index < messages.length; index++) {
    const message = messages[index]
    const next = messages[index + 1]
    const nextDay = next ? dayKey(next.createdAt) : 0
    const newDay = index === 0 || day !== previousDay
    // A reply starts its own group, so its quote sits above the avatar
    const endsRun =
      !next ||
      next.author !== message.author ||
      nextDay !== day ||
      next.replyTo !== undefined

    entries[index] = {
      message,
      isOwn: message.author === myId,
      isAuthorLead:
        newDay ||
        messages[index - 1].author !== message.author ||
        message.replyTo !== undefined,
      dateLabel: newDay && index > 0 ? formatDay(message.createdAt) : undefined,
      bottomSpacing: endsRun ? "relaxed" : "compact",
      isRunTail:
        !next || endsRun || next.createdAt - message.createdAt > RUN_PAUSE_MS,
      isMention:
        message.author !== myId && mentions(message.content.val).includes(myId),
      isFirstUnread: message === firstUnread,
    }

    previousDay = day
    day = nextDay
  }
  return entries
}
