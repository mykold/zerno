import {
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocHandle } from "zerno-react"
import { toast } from "sonner"
import { useSearchParams } from "react-router"
import {
  Virtuoso,
  type IndexLocationWithAlign,
  type VirtuosoHandle,
} from "react-virtuoso"
import { ArrowDownIcon, LockIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

import { useAppContext } from "@/app-context"
import { useCanWrite, useSavedUrl } from "@/hooks/channels"
import {
  originalId,
  useMessagePages,
  useSavedMessages,
  useSaveMessages,
} from "@/hooks/messages"
import { useVotes } from "@/hooks/polls"
import { useReactions } from "@/hooks/reactions"
import { useNewMessageTitle } from "@/hooks/notifications"
import {
  useCopyMessages,
  useDragSelection,
  useMessageSelection,
  useSelectionKeys,
} from "@/hooks/message-selection"
import { useMessageEditing } from "@/hooks/message-editing"
import { useVisible } from "@/hooks/browser"
import { Skeleton } from "@/components/ui/skeleton"
import { VirtuosoScroller } from "@/components/virtuoso-scroller"
import { cn } from "cn"
import { channelLink } from "@/lib/channel-link"
import {
  canEditMessage,
  type ChannelContent,
  type ZernoChannel,
  type ZernoMessage,
} from "@/service"
import { buildTimelineEntries, isUnread } from "./timeline"
import { ChatMessageEntry } from "./message"
import { EmptyChannel } from "./empty-channel"
import { ForwardDialog } from "./forward-dialog"

const FIRST_ITEM_INDEX = 1_000_000
const STICK_THRESHOLD = 32
const MARK_READ_MS = 30_000
const UNSTICK_KEYS = ["ArrowUp", "PageUp", "Home"]

// Keeps its last height while its messages are replaced. Safari drops the old
// ones before it adds the new, and would scroll up by their height meanwhile
const VirtuosoList = forwardRef<
  HTMLDivElement,
  { style?: CSSProperties; children?: ReactNode }
>(({ style, children }, ref) => (
  <div
    ref={ref}
    style={style}
    // Without the spacer above it
    className="min-h-[calc(var(--list-height)-1rem)] px-3 md:px-6"
  >
    {children}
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
  selectedChannelUrl: AutomergeUrl
  selectedChannel: ZernoChannel
  content: ChannelContent
}

export function ChannelMessageList({
  selectedChannelUrl,
  selectedChannel,
  content,
}: ChannelMessageListProps) {
  const { service, workspace, account: myId } = useAppContext()

  // Read once, so the divider stays put while the channel is open
  const [readUntil] = useState(
    () => workspace.fullDoc().lastRead[selectedChannelUrl] ?? {}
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

  const channel = useDocHandle<ZernoChannel>(selectedChannelUrl, {
    suspense: true,
  })
  const canWrite = useCanWrite(selectedChannelUrl)

  const toggleReaction = useCallback(
    async (id: string, emoji: string) => {
      try {
        await service.messages.toggleReaction({
          channel,
          message: messagesByIdRef.current.get(id)!,
          emoji,
          author: myId,
        })
      } catch (e) {
        const message = (e as Error).message
        toast.error("Could not react", { description: message })
      }
    },
    [service, channel, myId, messagesByIdRef]
  )

  const vote = useCallback(
    async (message: ZernoMessage, option: number) => {
      try {
        await service.messages.toggleVote({
          channel,
          message,
          option,
          author: myId,
        })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not vote", { description })
      }
    },
    [service, channel, myId]
  )

  useNewMessageTitle(messages, myId)

  const entries = useMemo(
    () => buildTimelineEntries(messages, myId, readUntil),
    [messages, myId, readUntil]
  )

  const firstId = entries[0]?.message.id
  const [first, setFirst] = useState({ id: firstId, index: FIRST_ITEM_INDEX })
  if (first.id !== firstId) {
    const prepended = entries.findIndex(
      (entry) => entry.message.id === first.id
    )
    setFirst({ id: firstId, index: first.index - Math.max(prepended, 0) })
  }

  const firstUnreadIndex = entries.findIndex((entry) => entry.isFirstUnread)
  // Search and copied links have `?message=`
  const [searchParams, setSearchParams] = useSearchParams()
  const linkedId = searchParams.get("message")
  const linkedIndex = entries.findIndex(
    (entry) => entry.message.id === linkedId
  )

  const {
    editingId,
    startEditing,
    stopEditing,
    startReplying,
    replyToId,
    showReplyingTo,
    lastOwnMessageIdRef,
  } = useMessageEditing()

  const {
    ids,
    isSelecting,
    anchor,
    toggle,
    selectRange,
    dropDeleted,
    forwarding,
    forward,
  } = useMessageSelection()
  const forwardMessage = useCallback(
    (message: ZernoMessage) => forward([message]),
    [forward]
  )

  const replyingTo =
    replyToId === undefined ? undefined : (messagesById.get(replyToId) ?? null)
  useEffect(() => {
    messagesByIdRef.current = messagesById
    showReplyingTo(replyingTo)
    dropDeleted()
  }, [messagesById, messagesByIdRef, replyingTo, showReplyingTo, dropDeleted])

  const isSavedChannel = useSavedUrl() === selectedChannelUrl
  const saved = useSavedMessages()
  const savedRef = useRef(saved)
  useEffect(() => {
    savedRef.current = saved
  }, [saved])
  const saveMessages = useSaveMessages(selectedChannelUrl)
  const toggleSaved = useCallback(
    async (message: ZernoMessage) => {
      const copy = savedRef.current.get(originalId(message))
      if (!copy) return await saveMessages([message])
      try {
        await service.messages.delete({ messageList: copy.list, id: copy.id })
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not remove it from Saved", { description })
        return
      }
      toast.success("Removed from Saved")
    },
    [service, saveMessages]
  )

  const copyMessages = useCopyMessages()
  const copyMessage = useCallback(
    (message: ZernoMessage) => copyMessages([message]),
    [copyMessages]
  )
  const copyLink = useCallback(
    async ({ id }: ZernoMessage) => {
      const link = channelLink({ channel: selectedChannelUrl, message: id })
      try {
        await navigator.clipboard.writeText(link)
      } catch (e) {
        const description = (e as Error).message
        toast.error("Could not copy the link", { description })
        return
      }
      toast.success("Link copied")
    },
    [selectedChannelUrl]
  )
  const selectMessage = useCallback(
    (id: string, isRange: boolean) => {
      if (isRange && anchor) selectRange(anchor, id)
      else toggle(id)
    },
    [anchor, selectRange, toggle]
  )

  const [deletingId, setDeletingId] = useState<string | null>(null)
  const deleteButtonRef = useRef<HTMLButtonElement>(null)
  const handleDelete = async () => {
    const messageList = deletingId && pageOf.get(deletingId)
    if (!messageList) return
    try {
      await service.messages.delete({ messageList, id: deletingId })
    } catch (e) {
      const message = (e as Error).message
      toast.error("Could not delete message", { description: message })
    }
  }
  const lastOwnMessageId =
    entries.findLast(({ isOwn, message }) => isOwn && canEditMessage(message))
      ?.message.id ?? null
  useEffect(() => {
    lastOwnMessageIdRef.current = lastOwnMessageId
  }, [lastOwnMessageId, lastOwnMessageIdRef])

  const virtuosoRef = useRef<VirtuosoHandle>(null)

  // Whether to keep the newest messages in view. Only scrolling up away from
  // the bottom unsticks, not the scroll Virtuoso adjusts while heights change:
  // Virtuoso's own at-bottom state turns false when a shown message grows and
  // stops following
  const stickRef = useRef(firstUnreadIndex < 0 && !linkedId)
  // A list that loads or jumps passes the bottom, which is not reading there
  const isJumpingRef = useRef(!!linkedId)
  const scrollerElRef = useRef<HTMLElement>(null)
  // By the rendered height: Virtuoso's scrollToIndex goes by its estimate,
  // short of the bottom while new messages are still being measured
  const scrollToBottom = useCallback(() => {
    requestAnimationFrame(() => {
      const el = scrollerElRef.current
      if (el) el.scrollTop = el.scrollHeight
    })
  }, [])
  // On an iPhone Virtuoso corrects the height only once the list stands still,
  // which moves the bottom away from where the scroll has ended
  const followOnceStill = (isScrolling: boolean) => {
    if (isScrolling) return
    requestAnimationFrame(() => {
      const el = scrollerElRef.current
      if (!el || !stickRef.current) return
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight
      if (gap > STICK_THRESHOLD) el.scrollTop = el.scrollHeight
    })
  }
  // Virtuoso reports it on mount, after the jump to the first unread
  const [isAtBottom, setIsAtBottom] = useState(false)
  const reportedAtBottomRef = useRef(false)
  // Virtuoso also reports the bottom for a moment before that jump, which
  // would mark everything as read, so the rendered height has to agree
  const handleAtBottom = useCallback((atBottom: boolean) => {
    reportedAtBottomRef.current = atBottom
    if (!atBottom) {
      setIsAtBottom(false)
      return
    }
    requestAnimationFrame(() => {
      const el = scrollerElRef.current
      if (!el || !reportedAtBottomRef.current || isJumpingRef.current) return
      const gap = el.scrollHeight - el.scrollTop - el.clientHeight
      if (gap > STICK_THRESHOLD) return
      stickRef.current = true
      setIsAtBottom(true)
    })
  }, [])
  // Read means seen: the newest message is on screen in a visible tab
  const [seen, setSeen] = useState(readUntil)
  const unreadCount = useMemo(
    () => messages.filter((message) => isUnread(message, myId, seen)).length,
    [messages, myId, seen]
  )
  // Newest message per author: what scrolling to the bottom has shown
  const latestByAuthor = useMemo(() => {
    const latest: Record<string, number> = {}
    for (const message of messages) {
      if (message.author !== myId) latest[message.author] = message.clock
    }
    return latest
  }, [messages, myId])

  const isVisible = useVisible()
  if (isAtBottom && isVisible && seen !== latestByAuthor) {
    setSeen(latestByAuthor)
  }
  const seenRef = useRef(seen)
  useLayoutEffect(() => {
    seenRef.current = seen
  }, [seen])

  // A write stays in the workspace forever, so not one for every message
  useLayoutEffect(() => {
    const markRead = () =>
      service.channelList.markRead({
        workspace,
        channelUrl: selectedChannelUrl,
        until: seenRef.current,
      })
    const timer = setInterval(markRead, MARK_READ_MS)
    document.addEventListener("visibilitychange", markRead)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", markRead)
      markRead()
    }
  }, [service, workspace, selectedChannelUrl])
  // Follows the bottom when the viewport shrinks, e.g. when the on-screen
  // keyboard opens
  const detachScrollerRef = useRef<() => void>(undefined)
  const scrollerRef = useCallback(
    (el: HTMLElement | Window | null) => {
      detachScrollerRef.current?.()
      scrollerElRef.current = el instanceof HTMLElement ? el : null
      if (!(el instanceof HTMLElement)) return
      let last = { top: el.scrollTop, height: el.scrollHeight }
      const onScroll = () => {
        if (isJumpingRef.current) return
        const gap = el.scrollHeight - el.scrollTop - el.clientHeight
        if (gap <= STICK_THRESHOLD) stickRef.current = true
        else if (el.scrollTop < last.top && el.scrollHeight === last.height)
          stickRef.current = false
        last = { top: el.scrollTop, height: el.scrollHeight }
      }
      // A hand scrolling up unsticks even when every scroll it makes comes
      // with a height change, as Virtuoso measures the messages it reaches
      const unstick = () => {
        if (el.scrollHeight > el.clientHeight) stickRef.current = false
      }
      const onWheel = (e: WheelEvent) => {
        if (e.deltaY < 0) unstick()
      }
      let touchY = 0
      const onTouchStart = (e: TouchEvent) => {
        touchY = e.touches[0].clientY
      }
      const onTouchMove = (e: TouchEvent) => {
        if (e.touches[0].clientY > touchY) unstick()
      }
      const onKeyDown = (e: KeyboardEvent) => {
        if (UNSTICK_KEYS.includes(e.key)) unstick()
      }
      el.addEventListener("scroll", onScroll, { passive: true })
      el.addEventListener("wheel", onWheel, { passive: true })
      el.addEventListener("touchstart", onTouchStart, { passive: true })
      el.addEventListener("touchmove", onTouchMove, { passive: true })
      el.addEventListener("keydown", onKeyDown)
      const resizeObserver = new ResizeObserver(() => {
        if (stickRef.current) scrollToBottom()
      })
      resizeObserver.observe(el)
      detachScrollerRef.current = () => {
        el.removeEventListener("scroll", onScroll)
        el.removeEventListener("wheel", onWheel)
        el.removeEventListener("touchstart", onTouchStart)
        el.removeEventListener("touchmove", onTouchMove)
        el.removeEventListener("keydown", onKeyDown)
        resizeObserver.disconnect()
      }
    },
    [scrollToBottom]
  )
  const [jumpedId, setJumpedId] = useState<string | null>(null)
  const jumpTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  const jumpTo = useCallback(
    (id: string) => {
      const index = entries.findIndex((entry) => entry.message.id === id)
      if (index < 0) return
      stickRef.current = false
      isJumpingRef.current = true
      // Not smooth: measuring the messages on the way stops it halfway
      virtuosoRef.current?.scrollToIndex({
        index,
        align: "center",
      })
      // Cleared first, so jumping to the same message blinks again
      setJumpedId(null)
      clearTimeout(jumpTimerRef.current)
      requestAnimationFrame(() => setJumpedId(id))
      jumpTimerRef.current = setTimeout(() => {
        setJumpedId(null)
        isJumpingRef.current = false
        handleAtBottom(reportedAtBottomRef.current)
      }, 1500)
    },
    [entries, handleAtBottom]
  )
  const showMessage = useCallback(
    (id: string) => {
      const index = entries.findIndex((entry) => entry.message.id === id)
      virtuosoRef.current?.scrollIntoView({ index })
    },
    [entries]
  )
  useSelectionKeys(scrollerElRef, showMessage)
  const startDrag = useDragSelection(scrollerElRef, () => {
    stickRef.current = false
  })

  // Jump once the linked message has loaded
  useEffect(() => {
    if (!linkedId) return
    if (linkedIndex >= 0) {
      jumpTo(linkedId)
    } else if (hasOlder || encryptedCount > 0) {
      loadOlder()
      return
    } else {
      isJumpingRef.current = false
      toast.error("Message not found", {
        id: "message-not-found",
        description: "It was deleted, or has not reached this device yet.",
      })
    }
    setSearchParams(
      (params) => {
        params.delete("message")
        return params
      },
      { replace: true }
    )
  }, [
    linkedId,
    linkedIndex,
    jumpTo,
    setSearchParams,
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
          <EmptyChannel url={selectedChannelUrl} channel={selectedChannel} />
        )}
      </div>
    )
  }

  return (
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
        scrollerRef={scrollerRef}
        atBottomStateChange={handleAtBottom}
        isScrolling={followOnceStill}
        totalListHeightChanged={(height) => {
          scrollerElRef.current?.style.setProperty(
            "--list-height",
            `${height}px`
          )
          if (stickRef.current) scrollToBottom()
        }}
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
          stickRef.current || entries.at(-1)?.isOwn ? "auto" : false
        }
        initialTopMostItemIndex={startAt}
        alignToBottom
        computeItemKey={(_, entry) => entry.message.id}
        itemContent={(_, entry) => (
          <ChatMessageEntry
            {...entry}
            messageList={pageOf.get(entry.message.id)}
            replyTo={
              entry.message.replyTo
                ? (messagesById.get(entry.message.replyTo) ?? null)
                : undefined
            }
            reactions={reactions.get(entry.message.id)}
            votes={votes.get(entry.message.id)}
            myId={myId}
            canWrite={canWrite}
            onReply={startReplying}
            onReact={toggleReaction}
            onVote={vote}
            onJumpTo={jumpTo}
            isFresh={Date.now() - entry.message.createdAt < 1000}
            isEditing={canWrite && editingId === entry.message.id}
            isJumpedTo={jumpedId === entry.message.id}
            isSelecting={isSelecting}
            isSelected={ids.has(entry.message.id)}
            onForward={forwardMessage}
            onSave={isSavedChannel ? undefined : toggleSaved}
            isSaved={saved.has(originalId(entry.message))}
            onCopy={copyMessage}
            onCopyLink={copyLink}
            onSelect={selectMessage}
            startEditing={startEditing}
            stopEditing={stopEditing}
            startDeleting={setDeletingId}
          />
        )}
      />
      {!isAtBottom && (
        <Button
          variant="outline"
          size="icon"
          aria-label="Scroll to the newest messages"
          className="absolute bottom-3 left-1/2 z-10 -translate-x-1/2 animate-in rounded-full bg-background shadow-md duration-150 zoom-in-90 fade-in dark:bg-background dark:hover:bg-muted"
          onClick={() => {
            stickRef.current = true
            scrollToBottom()
          }}
        >
          <ArrowDownIcon />
          {unreadCount > 0 && (
            <Badge className="absolute -top-2 -right-2 h-5 min-w-5 px-1 tabular-nums">
              {unreadCount}
            </Badge>
          )}
        </Button>
      )}
      <ForwardDialog
        from={selectedChannelUrl}
        messages={forwarding}
        onClose={() => forward([])}
      />
      <Dialog
        open={deletingId !== null}
        onOpenChange={(open) => !open && setDeletingId(null)}
      >
        <DialogContent
          // Not autoFocus: opened from the context menu, the menu still holds
          // the focus while the dialog mounts
          onOpenAutoFocus={(e) => {
            e.preventDefault()
            deleteButtonRef.current?.focus()
          }}
        >
          <DialogHeader>
            <DialogTitle>Delete message?</DialogTitle>
            <DialogDescription>
              It disappears for everyone in the channel.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button
                ref={deleteButtonRef}
                variant="destructive"
                onClick={handleDelete}
              >
                Delete
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
