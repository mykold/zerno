import {
  forwardRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import {
  Virtuoso,
  type IndexLocationWithAlign,
  type VirtuosoHandle,
} from "react-virtuoso"
import { ArrowDownIcon, LockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"

import { useAppContext } from "@/app-context"
import { useShortcut } from "@/hooks/browser"
import { useCanWrite } from "@/hooks/channels"
import { useMessagePages, useNotSent, useSeen } from "@/hooks/messages"
import { useVotes } from "@/hooks/polls"
import { useReactions } from "@/hooks/reactions"
import { useNewMessageTitle } from "@/hooks/notifications"
import {
  useDragSelection,
  useMessageSelection,
  useSelectionKeys,
} from "@/hooks/message-selection"
import { useMessageEditing } from "@/hooks/message-editing"
import { useLinkedMessage } from "@/hooks/navigation"
import { useBlink, useStickToBottom } from "@/hooks/message-scroll"
import { Skeleton } from "@/components/ui/skeleton"
import { VirtuosoScroller } from "@/components/virtuoso-scroller"
import { cn } from "cn"
import { canEditMessage } from "@/lib/can-edit-message"
import { type ChannelContent, type ZernoChannel } from "@/service"
import { ChatProvider } from "./chat-provider"
import { buildTimelineEntries } from "./timeline"
import { ChatMessageEntry } from "./message"
import { EmptyChannel } from "./empty-channel"

const FIRST_ITEM_INDEX = 1_000_000

// Keeps its last height while its messages are replaced. Safari drops the old
// ones before it adds the new, and would scroll up by their height meanwhile.
// Around the list and not on it: Virtuoso measures the messages again when the
// list itself changes its height, so one that became smaller would go unnoticed
const VirtuosoList = forwardRef<
  HTMLDivElement,
  { style?: CSSProperties; children?: ReactNode }
>(({ style, children }, ref) => (
  <div
    style={{ marginTop: style?.marginTop }}
    // Without the spacer above it
    className="min-h-[calc(var(--list-height)-1rem)]"
  >
    <div
      ref={ref}
      style={{ ...style, marginTop: undefined }}
      className="px-3 md:px-6"
    >
      {children}
    </div>
  </div>
))

function VirtuosoTopSpacer() {
  return <div className="h-4" />
}

const skeletonWidths = ["w-64", "w-96", "w-48", "w-80", "w-72", "w-56"]

// MARK: EncryptedListsNotice

function EncryptedListsNotice({ count }: { count: number }) {
  const visible = count > 0

  return (
    <div
      aria-hidden={!visible}
      className={cn(
        "pointer-events-none absolute inset-x-0 top-3 z-10 flex justify-center px-3 transition-all duration-300 ease-out",
        visible ? "translate-y-0 opacity-100" : "-translate-y-2 opacity-0"
      )}
    >
      <Badge
        variant="outline"
        className="h-auto shrink gap-1.5 bg-background px-3 py-1 text-xs font-normal whitespace-normal shadow-xs"
      >
        <LockIcon className="size-3 text-muted-foreground" />
        {count === 1 ? "1 member's" : `${count} members'`} messages are still
        encrypted. They arrive once their author comes online.
      </Badge>
    </div>
  )
}

export function ChannelMessageListSkeleton() {
  return (
    <div className="flex flex-1 flex-col justify-end gap-4 overflow-hidden px-3 pb-4 md:px-6">
      {Array.from({ length: 12 }, (_, i) => (
        <div key={i} className="flex gap-2">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-3 w-40" />
            <Skeleton
              className={cn(
                "h-8 max-w-full rounded-xl",
                skeletonWidths[i % skeletonWidths.length]
              )}
            />
          </div>
        </div>
      ))}
    </div>
  )
}

export interface ChannelMessageListProps {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  content: ChannelContent
}

export function ChannelMessageList({
  channelUrl,
  channel,
  content,
}: ChannelMessageListProps) {
  const { workspace, account } = useAppContext()

  // Read once, so the divider stays put while the channel is open
  const [readUntil] = useState(
    () => workspace.fullDoc().lastRead[channelUrl] ?? {}
  )

  const { messages, pages, pageOf, encryptedCount, hasOlder, loadOlder } =
    useMessagePages(content)
  const reactions = useReactions(pages, content.messages)
  const votes = useVotes(pages, content.messages)
  const messagesById = useMemo(
    () => new Map(messages.map((message) => [message.id, message])),
    [messages]
  )
  const { messagesByIdRef } = useMessageEditing()

  const canWrite = useCanWrite(channelUrl)
  const notSent = useNotSent()

  useNewMessageTitle(messages, account)

  const entries = useMemo(
    () => buildTimelineEntries(messages, account, readUntil),
    [messages, account, readUntil]
  )

  const firstNotSentId = messages.find(({ id }) => notSent.has(id))?.id

  const firstId = entries[0]?.message.id
  const [first, setFirst] = useState({ id: firstId, index: FIRST_ITEM_INDEX })
  if (first.id !== firstId) {
    const prepended = entries.findIndex(
      (entry) => entry.message.id === first.id
    )
    setFirst({ id: firstId, index: first.index - Math.max(prepended, 0) })
  }

  const firstUnreadIndex = entries.findIndex((entry) => entry.isFirstUnread)
  const [linkedId, forgetLinked] = useLinkedMessage()
  const linkedIndex = entries.findIndex(
    (entry) => entry.message.id === linkedId
  )

  const { editingId, replyToId, showReplyingTo, lastOwnMessageIdRef } =
    useMessageEditing()
  const { isSelecting, dropDeleted } = useMessageSelection()

  const replyingTo =
    replyToId === undefined ? undefined : (messagesById.get(replyToId) ?? null)
  useEffect(() => {
    messagesByIdRef.current = messagesById
    showReplyingTo(replyingTo)
    dropDeleted()
  }, [messagesById, messagesByIdRef, replyingTo, showReplyingTo, dropDeleted])

  const lastOwnMessageId =
    entries.findLast(({ isOwn, message }) => isOwn && canEditMessage(message))
      ?.message.id ?? null
  useEffect(() => {
    lastOwnMessageIdRef.current = lastOwnMessageId
  }, [lastOwnMessageId, lastOwnMessageIdRef])

  const virtuosoRef = useRef<VirtuosoHandle>(null)

  const {
    listRef,
    attach,
    isAtBottom,
    isStuck,
    stick,
    unstick,
    startJump,
    endJump,
    onAtBottomChange,
    onScrollingChange,
    onHeightChange,
  } = useStickToBottom({
    isStuck: firstUnreadIndex < 0 && !linkedId,
    isJumping: !!linkedId,
  })
  const unreadCount = useSeen({
    channelUrl,
    messages,
    readUntil,
    isAtBottom,
  })

  // Escape while selecting clears the selection
  useShortcut("toNewest", isSelecting ? undefined : stick)

  const { blinkingId, blink } = useBlink(endJump)
  const entriesRef = useRef(entries)
  useEffect(() => {
    entriesRef.current = entries
  }, [entries])
  const jumpTo = useCallback(
    (id: string) => {
      const index = entriesRef.current.findIndex(
        (entry) => entry.message.id === id
      )
      if (index < 0) return
      startJump()
      // Not smooth: measuring the messages on the way stops it halfway
      virtuosoRef.current?.scrollToIndex({ index, align: "center" })
      blink(id)
    },
    [startJump, blink]
  )
  const showMessage = useCallback((id: string) => {
    const index = entriesRef.current.findIndex(
      (entry) => entry.message.id === id
    )
    virtuosoRef.current?.scrollIntoView({ index })
  }, [])
  useSelectionKeys(listRef, showMessage)
  const startDrag = useDragSelection(listRef, unstick)

  // Jump once the linked message has loaded
  useEffect(() => {
    if (!linkedId) return
    if (linkedIndex >= 0) {
      jumpTo(linkedId)
    } else if (hasOlder || encryptedCount > 0) {
      loadOlder()
      return
    } else {
      endJump()
      toast.error("Message not found", {
        id: "message-not-found",
        description: "It was deleted, or has not reached this device yet.",
      })
    }
    forgetLinked()
  }, [
    linkedId,
    linkedIndex,
    jumpTo,
    endJump,
    forgetLinked,
    hasOlder,
    encryptedCount,
    loadOlder,
  ])

  useEffect(() => {
    if (!editingId) return
    const index = entries.findIndex((entry) => entry.message.id === editingId)
    if (index < 0) return
    virtuosoRef.current?.scrollIntoView({ index, behavior: "smooth" })
  }, [editingId, entries])

  // Once: Virtuoso gets there after a few renders, and by then the address no
  // longer has the linked message
  const [startAt, setStartAt] = useState<IndexLocationWithAlign>()
  if (!startAt && messages.length > 0) {
    if (linkedIndex >= 0) setStartAt({ index: linkedIndex, align: "center" })
    else if (firstUnreadIndex >= 0)
      setStartAt({ index: firstUnreadIndex, align: "start" })
    else setStartAt({ index: "LAST", align: "end" })
  }

  if (messages.length === 0) {
    return (
      <div className="relative flex min-h-0 flex-1 flex-col">
        <EncryptedListsNotice count={encryptedCount} />
        {encryptedCount > 0 ? (
          <ChannelMessageListSkeleton />
        ) : (
          <EmptyChannel channelUrl={channelUrl} channel={channel} />
        )}
      </div>
    )
  }

  return (
    <ChatProvider channelUrl={channelUrl} jumpTo={jumpTo}>
      <div
        onPointerDown={startDrag}
        className={cn(
          "@container/list relative flex min-h-0 flex-1 flex-col",
          isSelecting && "select-none"
        )}
      >
        <EncryptedListsNotice count={encryptedCount} />
        <Virtuoso
          ref={virtuosoRef}
          scrollerRef={attach}
          atBottomStateChange={onAtBottomChange}
          isScrolling={onScrollingChange}
          totalListHeightChanged={onHeightChange}
          // Or a message that grows is seen in a wrong place for a frame
          skipAnimationFrameInResizeObserver
          className="flex-1 animate-in duration-200 fade-in"
          tabIndex={0}
          aria-label="Messages"
          data={entries}
          firstItemIndex={first.index}
          startReached={loadOlder}
          components={{
            Scroller: VirtuosoScroller,
            List: VirtuosoList,
            Header: VirtuosoTopSpacer,
          }}
          followOutput={() =>
            isStuck() || entries.at(-1)?.isOwn ? "auto" : false
          }
          initialTopMostItemIndex={startAt}
          alignToBottom
          computeItemKey={(_, entry) => entry.message.id}
          itemContent={(_, entry) => (
            <ChatMessageEntry
              {...entry}
              listUrl={pageOf.get(entry.message.id)}
              replyTo={
                entry.message.replyTo
                  ? (messagesById.get(entry.message.replyTo) ?? null)
                  : undefined
              }
              reactions={reactions.get(entry.message.id)}
              votes={votes.get(entry.message.id)}
              isEditing={canWrite && editingId === entry.message.id}
              isJumpedTo={blinkingId === entry.message.id}
              isFirstNotSent={entry.message.id === firstNotSentId}
            />
          )}
        />
        {!isAtBottom && (
          <Button
            variant="outline"
            size="icon"
            aria-label="Scroll to the newest messages"
            className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 animate-in rounded-full bg-background shadow-md duration-150 zoom-in-90 fade-in dark:bg-background dark:hover:bg-muted"
            onClick={stick}
          >
            <ArrowDownIcon />
            {unreadCount > 0 && (
              <Badge className="absolute -top-2 -right-2 h-5 min-w-5 px-1 tabular-nums">
                {unreadCount}
              </Badge>
            )}
          </Button>
        )}
      </div>
    </ChatProvider>
  )
}
