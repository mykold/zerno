import { memo, useState, type MouseEvent } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CheckIcon } from "lucide-react"
import { cn } from "cn"

import { AccountAvatarLink, AccountLink } from "@/components/account-name"
import { Timestamp } from "@/components/timestamp"
import { Badge } from "@/components/ui/badge"
import { Message, MessageContent, MessageHeader } from "@/components/ui/message"
import { useMessageSelection } from "@/hooks/message-selection"
import type { Votes } from "@/hooks/polls"
import type { Reaction } from "@/hooks/reactions"
import type { ZernoMessage } from "@/service"
import { accountColor } from "@/utilities"
import { MessageBubble } from "./message-bubble"
import { MessageEditor } from "./message-editor"
import { Reactions } from "./reactions"
import { ReplyQuote } from "./reply-quote"
import type { ChatTimelineEntry } from "./timeline"

const FRESH_MS = 1000

const bottomSpacingClass = {
  compact: "pb-0.5",
  relaxed: "pb-4",
} as const

// MARK: DayDivider

interface DayDividerProps {
  date: string
}

function DayDivider({ date }: DayDividerProps) {
  return (
    <div className="flex items-center gap-3 py-1.5 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {date}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

function UnreadDivider() {
  return (
    <div className="flex items-center gap-2 py-1.5 text-xs font-medium text-red-500">
      <span className="h-px flex-1 bg-red-500/60" />
      New messages
    </div>
  )
}

/** Only this device has what is below it */
function NotSentDivider() {
  return (
    <div className="flex items-center gap-2 py-1.5 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      Not sent yet
    </div>
  )
}

// MARK: SelectionCheckbox

interface SelectionCheckboxProps {
  id: string
  bottomSpacing: ChatTimelineEntry["bottomSpacing"]
}

/** Covers the row, so nothing in the message reacts while selecting */
function SelectionCheckbox({ id, bottomSpacing }: SelectionCheckboxProps) {
  const { ids, isSelecting, anchor, toggle, selectRange } =
    useMessageSelection()
  if (!isSelecting) return null

  const isSelected = ids.has(id)
  const onClick = (e: MouseEvent) => {
    if (e.shiftKey && anchor) selectRange(anchor, id)
    else toggle(id)
  }

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={isSelected}
      aria-label="Select message"
      onClick={onClick}
      className={cn(
        "absolute -inset-x-3 inset-y-0 z-20 flex cursor-default items-center justify-end pr-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset md:-inset-x-6 md:pr-6",
        bottomSpacingClass[bottomSpacing],
        isSelected && "bg-foreground/8"
      )}
    >
      <span
        className={cn(
          "grid size-5 place-items-center rounded-full border border-muted-foreground/50",
          isSelected && "border-transparent bg-foreground text-background"
        )}
      >
        {isSelected && <CheckIcon className="size-3.5" />}
      </span>
    </button>
  )
}

// MARK: ChatMessageEntry

export interface ChatMessageEntryProps extends ChatTimelineEntry {
  /** The list it is in, `undefined` until that is known */
  listUrl: AutomergeUrl | undefined
  /** The replied message, `null` when it is unavailable */
  replyTo: ZernoMessage | null | undefined
  reactions: Reaction[] | undefined
  votes: Votes | undefined
  isEditing: boolean
  /** Blinks after a reply jumped to it */
  isJumpedTo: boolean
  isFirstNotSent: boolean
}

/**
 * A row of the chat. It gets only what is shown, what can be done with the
 * message its parts take from {@link useChat}
 */
export const ChatMessageEntry = memo(function ChatMessageEntry({
  message,
  listUrl,
  replyTo,
  reactions,
  votes,
  isOwn,
  isAuthorLead,
  dateLabel,
  bottomSpacing,
  isRunTail,
  isMention,
  isFirstUnread,
  isEditing,
  isJumpedTo,
  isFirstNotSent,
}: ChatMessageEntryProps) {
  // One that has just come slides in
  const [isFresh] = useState(() => Date.now() - message.createdAt < FRESH_MS)

  return (
    <div
      data-message-id={message.id}
      className={cn(
        "group/row relative transition-colors",
        bottomSpacingClass[bottomSpacing],
        isFresh && "animate-in duration-200 fade-in slide-in-from-bottom-2",
        isMention &&
          "-mx-3 bg-blue-500/10 px-3 shadow-[inset_2px_0_0] shadow-blue-500 md:-mx-6 md:px-6",
        isEditing && "-mx-3 rounded-md bg-amber-500/10 px-3 md:-mx-6 md:px-6",
        isJumpedTo &&
          "-mx-3 animate-jump-flash rounded-md px-3 md:-mx-6 md:px-6"
      )}
    >
      {dateLabel && <DayDivider date={dateLabel} />}
      {isFirstUnread && <UnreadDivider />}
      {isFirstNotSent && <NotSentDivider />}
      {replyTo !== undefined && <ReplyQuote message={replyTo} />}
      <Message>
        {isAuthorLead && <AccountAvatarLink id={message.author} />}
        <MessageContent className={cn("gap-1", !isAuthorLead && "ps-10")}>
          {isAuthorLead && (
            <MessageHeader className="gap-2 px-0">
              <AccountLink
                id={message.author}
                className="font-semibold"
                style={{ color: accountColor(message.author, true) }}
              />
              {isOwn && <Badge variant="secondary">you</Badge>}
              <Timestamp timestamp={message.createdAt} />
            </MessageHeader>
          )}
          {isEditing ? (
            <MessageEditor message={message} listUrl={listUrl} />
          ) : (
            <MessageBubble
              message={message}
              listUrl={listUrl}
              votes={votes}
              isAuthorLead={isAuthorLead}
              isRunTail={isRunTail}
            />
          )}
          {reactions && <Reactions message={message} reactions={reactions} />}
        </MessageContent>
      </Message>
      <SelectionCheckbox id={message.id} bottomSpacing={bottomSpacing} />
    </div>
  )
})
