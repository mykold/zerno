import { memo, useState, type MouseEvent } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CheckIcon, SmileIcon } from "lucide-react"
import { cn } from "cn"

import { AccountAvatarLink, AccountLink } from "@/components/account-name"
import { Timestamp } from "@/components/timestamp"
import { Badge } from "@/components/ui/badge"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { Message, MessageContent, MessageHeader } from "@/components/ui/message"
import { useIsTouch, useTouchGestures } from "@/hooks/browser"
import { useMessageSelection } from "@/hooks/message-selection"
import type { Votes } from "@/hooks/polls"
import type { Reaction } from "@/hooks/reactions"
import type { ZernoMessage } from "@/service"
import { accountColor } from "@/utilities"
import { MessageActionMenuItems, useMessageActions } from "./actions"
import { useChat } from "./chat-provider"
import { MessageBubble } from "./message-bubble"
import { MessageEditor } from "./message-editor"
import { MessageSheet } from "./message-sheet"
import { QuickReactionItems, Reactions } from "./reactions"
import { ReactionsDialog } from "./reactions-dialog"
import { ReplyQuote } from "./reply-quote"
import type { ChatTimelineEntry } from "./timeline"
import { WrittenOn } from "./written-on"

const FRESH_MS = 1000
const LIKE = "👍"

const bottomSpacingClass = {
  compact: "pb-[calc(0.125rem*var(--chat-spacing))]",
  relaxed: "pb-[calc(1rem*var(--chat-spacing))]",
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
    <div className="flex items-center gap-2 py-1.5 text-xs font-medium text-unread">
      <span className="h-px flex-1 bg-unread/60" />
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
        isOwn && "[--bubble:var(--bubble-own)]",
        isFresh && "animate-in duration-200 fade-in slide-in-from-bottom-2",
        isMention &&
          "-mx-3 bg-mention/10 px-3 shadow-[inset_2px_0_0] shadow-mention md:-mx-6 md:px-6",
        isEditing && "-mx-3 rounded-md bg-highlight/10 px-3 md:-mx-6 md:px-6",
        isJumpedTo &&
          "-mx-3 animate-jump-flash rounded-md px-3 md:-mx-6 md:px-6"
      )}
    >
      {dateLabel && <DayDivider date={dateLabel} />}
      {isFirstUnread && <UnreadDivider />}
      {isFirstNotSent && <NotSentDivider />}
      <MessageBody
        message={message}
        listUrl={listUrl}
        replyTo={replyTo}
        reactions={reactions}
        votes={votes}
        isOwn={isOwn}
        isAuthorLead={isAuthorLead}
        isRunTail={isRunTail}
        bottomSpacing={bottomSpacing}
        isEditing={isEditing}
      />
      <SelectionCheckbox id={message.id} bottomSpacing={bottomSpacing} />
    </div>
  )
})

// MARK: MessageBody

type MessageBodyProps = Pick<
  ChatMessageEntryProps,
  | "message"
  | "listUrl"
  | "replyTo"
  | "reactions"
  | "votes"
  | "isOwn"
  | "isAuthorLead"
  | "isRunTail"
  | "bottomSpacing"
  | "isEditing"
>

// A dialog that is opened from the message has a menu of its own
const keepMenuOfDialogs = (e: MouseEvent) => {
  if (!e.currentTarget.contains(e.target as Element)) e.stopPropagation()
}

/** The message with everything that you can do with it, over the whole width */
function MessageBody({
  message,
  listUrl,
  replyTo,
  reactions = [],
  votes,
  isOwn,
  isAuthorLead,
  isRunTail,
  bottomSpacing,
  isEditing,
}: MessageBodyProps) {
  const { canWrite, react, reply } = useChat()
  const isTouch = useIsTouch()
  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const [isShowingReactions, setIsShowingReactions] = useState(false)
  const showReactions = () => setIsShowingReactions(true)

  const actions = useMessageActions(message, listUrl)
  if (reactions.length > 0) {
    const label = "Reactions"
    const action = { label, icon: SmileIcon, onSelect: showReactions }
    actions.unshift({ ...action, isInMenuOnly: true })
  }

  const { swipe, handlers } = useTouchGestures({
    onLongPress: (target) => {
      if (target.closest("[data-reaction]")) showReactions()
      else setIsSheetOpen(true)
    },
    onDoubleTap: canWrite ? () => react(message, LIKE) : undefined,
    onSwipeLeft: canWrite ? () => reply(message) : undefined,
  })

  // A mouse next to a touch screen gets the sheet as well
  const openSheet = (e: MouseEvent) => {
    handlers.onContextMenu(e)
    if (!isTouch || e.defaultPrevented) return
    e.preventDefault()
    setIsSheetOpen(true)
  }

  const areaClass = cn(
    "-mx-3 px-3 md:-mx-6 md:px-6",
    bottomSpacingClass[bottomSpacing]
  )
  const content = (
    <>
      {replyTo !== undefined && <ReplyQuote message={replyTo} />}
      <Message onContextMenu={keepMenuOfDialogs}>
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
              ownListUrl={isOwn ? listUrl : undefined}
              votes={votes}
              actions={actions}
              swipe={swipe}
              isAuthorLead={isAuthorLead}
              isRunTail={isRunTail}
            />
          )}
          <Reactions
            message={message}
            reactions={reactions}
            onShow={showReactions}
          />
        </MessageContent>
      </Message>
    </>
  )
  // The text field has the menu of the browser
  if (isEditing) return <div className={areaClass}>{content}</div>

  return (
    <ContextMenu>
      <ContextMenuTrigger
        asChild
        {...handlers}
        onContextMenu={openSheet}
        // A finger has the sheet
        disabled={isTouch}
        className={cn(
          areaClass,
          "touch-pan-y touch-pinch-zoom select-text data-[state=open]:bg-foreground/5 pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
        )}
      >
        <div>{content}</div>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
        {canWrite && (
          <>
            <QuickReactionItems message={message} />
            <ContextMenuSeparator />
          </>
        )}
        <MessageActionMenuItems actions={actions} />
        <WrittenOn message={message} listUrl={listUrl} />
      </ContextMenuContent>
      <MessageSheet
        message={message}
        listUrl={listUrl}
        actions={actions}
        open={isSheetOpen}
        setOpen={setIsSheetOpen}
      />
      {reactions.length > 0 && (
        <ReactionsDialog
          reactions={reactions}
          open={isShowingReactions}
          setOpen={setIsShowingReactions}
        />
      )}
    </ContextMenu>
  )
}
