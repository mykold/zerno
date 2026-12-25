import {
  memo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { CheckIcon } from "lucide-react"
import { toast } from "sonner"
import { useDocText } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useMessageEditing } from "@/hooks/message-editing"
import { useIsTouch, useLongPress } from "@/hooks/browser"
import { accountColor, formatTimestamp } from "@/utilities"
import { Markdown } from "@/components/ui/markdown"
import { Timestamp } from "@/components/timestamp"
import {
  AccountName,
  AccountLink,
  AccountAvatarLink,
} from "@/components/account-name"
import { MentionLabels, mentionComponents } from "@/components/mention"
import { linkMentions } from "@/lib/mentions"
import { AccountAvatar } from "@/components/account-avatar"
import { Badge } from "@/components/ui/badge"
import { Bubble, BubbleContent } from "@/components/ui/bubble"
import { Message, MessageContent, MessageHeader } from "@/components/ui/message"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import { cn } from "cn"
import {
  canEditMessage,
  DRAFT_PAUSE_MS,
  messageText,
  type ZernoMessage,
} from "@/service"
import type { ChatTimelineEntry } from "./timeline"
import {
  getMessageActions,
  MessageActionButtons,
  MessageActionMenuItems,
} from "./actions"
import { NoteCard } from "@/components/notes/note-card"
import { sharedNote } from "@/lib/channel-link"
import { Files } from "./files"
import { ForwardedAuthor, ForwardedSource } from "./forwarded-from"
import { MessageSheet } from "./message-sheet"
import { Poll } from "./poll"
import { QuickReactionItems, ReactionPicker, Reactions } from "./reactions"
import type { Votes } from "@/hooks/polls"
import type { Reaction } from "@/hooks/reactions"

// TODO: Make this configurable
const MESSAGE_PREVIEW_LENGTH = 2000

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

// MARK: MessageExpandableContent

interface MessageExpandableContentProps {
  content: string
}

function MessageExpandableContent({ content }: MessageExpandableContentProps) {
  const [isExpanded, setIsExpanded] = useState(false)

  if (isExpanded || content.length <= MESSAGE_PREVIEW_LENGTH) {
    return (
      <Markdown components={mentionComponents}>
        {linkMentions(content)}
      </Markdown>
    )
  }

  return (
    <>
      <div className="relative max-h-64 overflow-hidden">
        <Markdown components={mentionComponents}>
          {linkMentions(content.slice(0, MESSAGE_PREVIEW_LENGTH))}
        </Markdown>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-linear-to-t from-bubble to-transparent" />
      </div>
      <Button
        variant="link"
        size="sm"
        className="h-auto p-0 text-muted-foreground"
        onClick={() => setIsExpanded(true)}
      >
        Show all
      </Button>
    </>
  )
}

// MARK: MessageInlineEditor

interface MessageInlineEditorProps {
  message: ZernoMessage
  messageList: AutomergeUrl | undefined
  onClose: () => void
}

function MessageInlineEditor({
  message,
  messageList,
  onClose,
}: MessageInlineEditorProps) {
  const { service, workspace } = useAppContext()
  const { channelUrl } = useMessageEditing()
  const isTouch = useIsTouch()
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const [draft, setDraft] = useDocText(
    workspace,
    ["drafts", channelUrl, "edit", "content"],
    textareaRef,
    { pause: DRAFT_PAUSE_MS }
  )

  // A message with files may lose its text
  const canSave = !!draft.trim() || !!message.files

  const handleSave = async () => {
    if (!messageList) return
    if (!canSave) return
    onClose()
    try {
      await service.messages.edit({
        messageList,
        id: message.id,
        content: draft.trim(),
      })
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not edit message", { description: message })
    }
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Escape") {
      onClose()
      return
    }
    if (
      isTouch ||
      e.key !== "Enter" ||
      e.shiftKey ||
      e.nativeEvent.isComposing
    ) {
      return
    }
    e.preventDefault()
    handleSave()
  }

  return (
    <Bubble variant="outline" className="max-w-[min(80%,40rem)]">
      <BubbleContent className="py-1">
        {message.files && (
          <div className="-mx-3 -mt-1 mb-1">
            <Files files={message.files} />
          </div>
        )}
        <Textarea
          ref={textareaRef}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
          onFocus={(e) =>
            e.currentTarget.setSelectionRange(draft.length, draft.length)
          }
          className="min-h-0 w-auto max-w-full resize-none border-none p-0 leading-relaxed focus-visible:ring-0 dark:bg-transparent"
        />
        <div className="flex gap-3">
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-muted-foreground"
            onClick={onClose}
          >
            <span className="pointer-coarse:hidden">escape to </span>cancel
          </Button>
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-muted-foreground"
            onClick={handleSave}
            disabled={!messageList || !canSave}
          >
            <span className="pointer-coarse:hidden">enter to </span>save
          </Button>
        </div>
      </BubbleContent>
    </Bubble>
  )
}

// MARK: ReplyQuote

interface ReplyQuoteProps {
  /** `null` when the message was deleted or its list is still encrypted */
  message: ZernoMessage | null
  onJumpTo: (id: string) => void
}

// Discord style: a spine from the avatar up to the replied message
function ReplyQuote({ message, onJumpTo }: ReplyQuoteProps) {
  return (
    <div className="relative mb-1 flex min-w-0 ps-10 text-xs">
      <span className="absolute start-4 top-1/2 -bottom-1 w-5 rounded-tl-md border-s-2 border-t-2 border-muted-foreground/40" />
      {message ? (
        <button
          type="button"
          onClick={() => onJumpTo(message.id)}
          className="group/quote flex max-w-[min(80%,40rem)] min-w-0 cursor-pointer items-center gap-1.5 text-start"
        >
          <AccountAvatar id={message.author} className="size-4" />
          <span
            className="shrink-0 font-medium"
            style={{ color: accountColor(message.author, true) }}
          >
            <AccountName id={message.author} />
          </span>
          <span className="min-w-0 truncate text-muted-foreground group-hover/quote:text-foreground">
            <MentionLabels content={messageText(message)} />
          </span>
        </button>
      ) : (
        <p className="text-muted-foreground italic">
          Original message is unavailable
        </p>
      )}
    </div>
  )
}

// MARK: MessageBubble

interface MessageBubbleProps {
  message: ZernoMessage
  votes: Votes | undefined
  myId: string
  canDelete: boolean
  canWrite: boolean
  isOwn: boolean
  isAuthorLead: boolean
  isRunTail: boolean
  isSelecting: boolean
  onForward: () => void
  onSave?: () => void
  isSaved: boolean
  onCopy: () => void
  onCopyLink: () => void
  onSelect: () => void
  onEdit: () => void
  onDelete: () => void
  onReply: () => void
  onReact: (emoji: string) => void
  onVote: (option: number) => void
}

function MessageBubble({
  message,
  votes,
  myId,
  canDelete,
  canWrite,
  isOwn,
  isAuthorLead,
  isRunTail,
  isSelecting,
  onForward,
  onSave,
  isSaved,
  onCopy,
  onCopyLink,
  onSelect,
  onEdit,
  onDelete,
  onReply,
  onReact,
  onVote,
}: MessageBubbleProps) {
  const actions = getMessageActions({
    isOwn,
    canEdit: canWrite && canEditMessage(message),
    canDelete,
    canReply: canWrite,
    canCopy: !!message.content.val,
    onReply,
    onForward,
    onSave,
    isSaved,
    onCopy,
    onCopyLink,
    onSelect,
    onEdit,
    onDelete,
  })

  const note = sharedNote(message.content.val)

  const [isSheetOpen, setIsSheetOpen] = useState(false)
  const longPress = useLongPress(() => setIsSheetOpen(true))

  return (
    <ContextMenu>
      <ContextMenuTrigger
        asChild
        {...longPress}
        className="select-text pointer-coarse:select-none pointer-coarse:[-webkit-touch-callout:none]"
      >
        <Bubble variant="chat" className="max-w-[min(80%,40rem)]">
          {!isAuthorLead && (
            <span
              className={cn(
                "absolute top-0 right-full mt-1.5 mr-2 text-xs whitespace-nowrap text-muted-foreground opacity-0 transition-opacity duration-100 group-focus-within/row:opacity-100 group-hover/row:opacity-100 pointer-coarse:right-auto pointer-coarse:left-full pointer-coarse:mr-0 pointer-coarse:ml-2",
                isRunTail && "pointer-coarse:opacity-100"
              )}
            >
              {formatTimestamp(message.createdAt).time}
            </span>
          )}
          <BubbleContent
            className={cn(
              "border-0 p-0",
              // An outline sets it apart from the words of who forwarded it
              message.forwarded && "ring-1 ring-border ring-inset"
            )}
          >
            {message.forwarded && (
              <div
                className={cn(
                  "px-2.5 pt-1.5",
                  message.files && "pb-1.5",
                  message.files && "w-0 min-w-full"
                )}
              >
                <ForwardedAuthor forwarded={message.forwarded} />
              </div>
            )}
            {/* As wide as the files, so a long caption wraps under them */}
            {message.files && <Files files={message.files} />}
            {(message.content.val || message.editedAt) && (
              <div
                className={cn(
                  "border border-transparent px-2.5 py-1",
                  message.files && "w-0 min-w-full"
                )}
              >
                {note ? (
                  <NoteCard link={note} />
                ) : (
                  <MessageExpandableContent content={message.content.val} />
                )}
                {message.poll && (
                  <Poll
                    question={message.content.val}
                    poll={message.poll}
                    votes={votes}
                    myId={myId}
                    canWrite={canWrite}
                    onVote={onVote}
                  />
                )}
                {message.editedAt && (
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    (edited)
                  </span>
                )}
              </div>
            )}
            {message.forwarded && (
              <div
                className={cn(
                  "px-2.5 pb-1.5",
                  message.files && "w-0 min-w-full",
                  message.files && !message.content.val && "pt-1.5"
                )}
              >
                <ForwardedSource forwarded={message.forwarded} />
              </div>
            )}
          </BubbleContent>
          {!isSelecting && (
            <MessageActionButtons actions={actions}>
              {canWrite && <ReactionPicker onReact={onReact} />}
            </MessageActionButtons>
          )}
        </Bubble>
      </ContextMenuTrigger>
      <ContextMenuContent onCloseAutoFocus={(e) => e.preventDefault()}>
        {canWrite && (
          <>
            <QuickReactionItems onReact={onReact} />
            <ContextMenuSeparator />
          </>
        )}
        <MessageActionMenuItems actions={actions} />
      </ContextMenuContent>
      <MessageSheet
        open={isSheetOpen}
        setOpen={setIsSheetOpen}
        actions={actions}
        canReact={canWrite}
        onReact={onReact}
      />
    </ContextMenu>
  )
}

// MARK: SelectionCheckbox

interface SelectionCheckboxProps {
  isSelected: boolean
  bottomSpacing: ChatTimelineEntry["bottomSpacing"]
  onClick: (e: MouseEvent) => void
}

// Covers the row, so nothing in the message reacts while selecting
function SelectionCheckbox({
  isSelected,
  bottomSpacing,
  onClick,
}: SelectionCheckboxProps) {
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
  messageList: AutomergeUrl | undefined
  /** The replied message, `null` when it is unavailable */
  replyTo: ZernoMessage | null | undefined
  reactions: Reaction[] | undefined
  votes: Votes | undefined
  myId: string
  canWrite: boolean
  onReply: (message: ZernoMessage) => void
  onReact: (id: string, emoji: string) => void
  onVote: (message: ZernoMessage, option: number) => void
  onJumpTo: (id: string) => void
  isFresh: boolean
  isEditing: boolean
  /** Blinks after a reply jumped to it */
  isJumpedTo: boolean
  isSelecting: boolean
  isSelected: boolean
  onForward: (message: ZernoMessage) => void
  onSave?: (message: ZernoMessage) => void
  isSaved: boolean
  onCopy: (message: ZernoMessage) => void
  onCopyLink: (message: ZernoMessage) => void
  onSelect: (id: string, isRange: boolean) => void
  startEditing: (id: string) => void
  stopEditing: () => void
  startDeleting: (id: string) => void
}

export const ChatMessageEntry = memo(function ChatMessageEntry({
  message,
  messageList,
  replyTo,
  reactions,
  votes,
  myId,
  canWrite,
  onReply,
  onReact,
  onVote,
  onJumpTo,
  isOwn,
  isAuthorLead,
  dateLabel,
  bottomSpacing,
  isRunTail,
  isMention,
  isFirstUnread,
  isFresh,
  isEditing,
  isJumpedTo,
  isSelecting,
  isSelected,
  onForward,
  onSave,
  isSaved,
  onCopy,
  onCopyLink,
  onSelect,
  startEditing,
  stopEditing,
  startDeleting,
}: ChatMessageEntryProps) {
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
      {replyTo !== undefined && (
        <ReplyQuote message={replyTo} onJumpTo={onJumpTo} />
      )}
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
            <MessageInlineEditor
              message={message}
              messageList={messageList}
              onClose={stopEditing}
            />
          ) : (
            <MessageBubble
              message={message}
              votes={votes}
              myId={myId}
              canDelete={!!messageList}
              isOwn={isOwn}
              isAuthorLead={isAuthorLead}
              isRunTail={isRunTail}
              isSelecting={isSelecting}
              canWrite={canWrite}
              onForward={() => onForward(message)}
              onSave={onSave && (() => onSave(message))}
              isSaved={isSaved}
              onCopy={() => onCopy(message)}
              onCopyLink={() => onCopyLink(message)}
              onSelect={() => onSelect(message.id, false)}
              onEdit={() => startEditing(message.id)}
              onDelete={() => startDeleting(message.id)}
              onReply={() => onReply(message)}
              onReact={(emoji) => onReact(message.id, emoji)}
              onVote={(option) => onVote(message, option)}
            />
          )}
          {reactions && reactions.length > 0 && (
            <Reactions
              reactions={reactions}
              myId={myId}
              canWrite={canWrite}
              onReact={(emoji) => onReact(message.id, emoji)}
            />
          )}
        </MessageContent>
      </Message>
      {isSelecting && (
        <SelectionCheckbox
          isSelected={isSelected}
          bottomSpacing={bottomSpacing}
          onClick={(e) => onSelect(message.id, e.shiftKey)}
        />
      )}
    </div>
  )
})
