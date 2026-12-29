import type { MouseEvent } from "react"
import { Link, Navigate } from "react-router"
import { Link2Icon, PencilLineIcon, SquarePenIcon } from "lucide-react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { Happened } from "@/components/happened"
import { MentionLabels } from "@/components/mention"
import { NoteIcon } from "@/components/notes/note-icon"
import { OnlyDevice } from "@/components/only-device"
import { PeopleColumn, PeopleColumnSkeleton } from "@/components/people"
import { CreateChannelPopover } from "@/components/sidebar/create-channel-popover"
import { OpenChannelPopover } from "@/components/sidebar/open-channel-popover"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty"
import { SidebarTrigger } from "@/components/ui/sidebar"
import { Skeleton } from "@/components/ui/skeleton"
import { TimeAgo } from "@/components/time-ago"
import { NewsBadge, UnreadBadge } from "@/components/unread-badge"
import { useNames } from "@/hooks/accounts"
import { useChannelUrls } from "@/hooks/channels"
import {
  useOpenEvent,
  useReadUntil,
  useRecentChannels,
  useUnread,
  type RecentChannel,
} from "@/hooks/messages"
import { useNoteNews, useRecentNotes, type RecentNote } from "@/hooks/notes"
import { isUnread } from "@/components/chat/timeline"
import { useIsChannelList } from "@/hooks/navigation"
import { useIsMobile } from "@/hooks/use-mobile"
import { channelPath } from "@/lib/channel-link"
import { messageText, noteSummary, type ZernoMessage } from "@/service"
import { formatWhen } from "@/utilities"
import { cn } from "cn"

const SHOWN_CHANNELS = 6
const SHOWN_LINES = 3
const SHOWN_NOTES = 6
// People come under them, and all channels are in the list
const SHOWN_ON_PHONE = 3

const TIME = "shrink-0 text-xs font-normal text-muted-foreground tabular-nums"
const GRID = "grid gap-3 @2xl/home:grid-cols-2"
const CARD =
  "flex h-full flex-col gap-3 rounded-xl border p-4 outline-none [a]:hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"

/** What is on the screen until a channel is picked */
export function Home() {
  const isMobile = useIsMobile()
  const isChannelList = useIsChannelList()
  const channelUrls = useChannelUrls()

  if (isChannelList) return null
  if (isMobile && channelUrls.length === 0) return <Navigate to="/" replace />
  if (channelUrls.length === 0) return <NoChannels />
  return <RecentChannels />
}

// MARK: NoChannels

function NoChannels() {
  return (
    <Empty className="h-(--app-height) w-full">
      <EmptyHeader className="max-w-sm">
        <EmptyMedia>
          <img src="/favicon.svg" alt="" className="size-12" />
        </EmptyMedia>
        <EmptyTitle className="text-lg">No channels yet</EmptyTitle>
        <EmptyDescription className="text-sm">
          Create a channel and invite people, or open one by the link that
          someone gave you.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="flex-row justify-center">
        <CreateChannelPopover>
          <Button>
            <SquarePenIcon />
            Create channel
          </Button>
        </CreateChannelPopover>
        <OpenChannelPopover>
          <Button variant="outline">
            <Link2Icon />
            Open channel
          </Button>
        </OpenChannelPopover>
      </EmptyContent>
    </Empty>
  )
}

// MARK: RecentChannels

function RecentChannels() {
  const isMobile = useIsMobile()
  const channels = useRecentChannels()
  const notes = useRecentNotes(channels)
  // The order comes from the messages, so the cards wait for the first of them
  const isKnown = channels.some(({ messages }) => messages.length > 0)
  const isLoading = channels.some(({ isLoading }) => isLoading)
  if (channels.length === 0 || (isLoading && !isKnown)) return <HomeSkeleton />

  return (
    <HomeFrame people={<PeopleColumn />}>
      <OnlyDevice className="mb-3" />
      <ul className={GRID}>
        {channels
          .slice(0, isMobile ? SHOWN_ON_PHONE : SHOWN_CHANNELS)
          .map((recent) => (
            <li key={recent.channelUrl} className="min-w-0">
              <ChannelCard {...recent} />
            </li>
          ))}
      </ul>
      {notes.length > 0 && (
        <section aria-labelledby="home-notes">
          <h2 id="home-notes" className="pt-8 pb-3 text-lg font-semibold">
            Pages
          </h2>
          <ul className={GRID}>
            {notes
              .slice(0, isMobile ? SHOWN_ON_PHONE : SHOWN_NOTES)
              .map((recent) => (
                <li key={recent.noteUrl} className="min-w-0">
                  <NoteRow {...recent} />
                </li>
              ))}
          </ul>
        </section>
      )}
    </HomeFrame>
  )
}

// MARK: ChannelCard

function ChannelCard({
  channelUrl,
  channel,
  messages,
  isLoading,
}: RecentChannel) {
  const { workspace, account } = useAppContext()
  const unread = useUnread(channelUrl)
  const readUntil = useReadUntil(channelUrl)
  const draft = useDocSelector(workspace, (d) =>
    d.drafts[channelUrl]?.content.trim()
  )
  const last = messages.at(-1)
  const isEmpty = !last && !draft && !isLoading

  return (
    <Link to={channelPath({ channelUrl })} className={CARD}>
      <span className="flex h-5 items-center gap-2">
        <ChannelIcon
          icon={channel.icon}
          className="size-4 shrink-0 text-muted-foreground"
        />
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
          <EmojiText text={channel.name} />
        </span>
        {unread.count > 0 && <UnreadBadge {...unread} />}
      </span>
      <span className="flex flex-col gap-2 text-sm text-muted-foreground">
        {isLoading && <LineSkeletons />}
        {isEmpty && "No messages yet"}
        {messages.slice(draft ? 1 - SHOWN_LINES : 0).map((message) => (
          <MessageLine
            key={message.id}
            message={message}
            isNew={isUnread(message, account, readUntil)}
          />
        ))}
        {draft && (
          <span className="flex h-5 items-center gap-2">
            <PencilLineIcon aria-label="Draft" className="mx-0.5 size-4" />
            <span className="min-w-0 flex-1 truncate">
              <EmojiText text={draft} />
            </span>
          </span>
        )}
      </span>
    </Link>
  )
}

function MessageLine({
  message,
  isNew,
}: {
  message: ZernoMessage
  isNew: boolean
}) {
  const { account } = useAppContext()
  const nameOf = useNames()
  let author = nameOf(message.author)
  if (message.author === account) author = "You"

  return (
    <span
      className={cn("flex h-5 items-center gap-2", isNew && "text-foreground")}
    >
      <AccountAvatar id={message.author} className="size-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium text-foreground">
          <EmojiText text={author} />
        </span>{" "}
        <MentionLabels content={messageText(message)} />
      </span>
      <TimeAgo at={message.createdAt} className={TIME} />
    </span>
  )
}

// MARK: NoteRow

function NoteRow({
  noteUrl,
  note,
  info,
  channelUrl,
  channel,
  touch,
}: RecentNote) {
  const news = useNoteNews(channelUrl)({ noteUrl, info, touch })
  const { done, tasks } = noteSummary(note)
  const openEvent = useOpenEvent()

  const handleClick = (e: MouseEvent) => {
    // In a new tab it opens on its own
    if (info.kind !== "event" || e.ctrlKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    openEvent(channelUrl, noteUrl)
  }

  return (
    <Link
      to={channelPath({ channelUrl, notes: noteUrl })}
      onClick={handleClick}
      className={cn(CARD, "flex-row items-center py-3")}
    >
      <NoteIcon
        kind={info.kind}
        className="size-4 shrink-0 text-muted-foreground"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">
          <EmojiText text={note.title || "Untitled"} />
        </span>
        <span className="block truncate text-xs text-muted-foreground">
          <EmojiText text={channel.name} />
          {tasks > 0 && `, ${done} of ${tasks} done`}
          {info.when && `, ${formatWhen(info.when)}`}
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted-foreground">
          <Happened what={touch.what} at={touch.time} by={touch.author} />
        </span>
      </span>
      {news && <NewsBadge news={news} />}
    </Link>
  )
}

// MARK: HomeSkeleton

function HomeFrame({
  people,
  children,
}: {
  people: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="@container/page h-(--app-height) w-full overflow-y-auto bg-background">
      <header className="sticky top-0 z-10 flex h-12 items-center gap-2 border-b bg-background px-3 md:hidden">
        <SidebarTrigger />
        <h1 className="text-base font-semibold">Home</h1>
      </header>
      <div className="flex flex-col @4xl/page:flex-row">
        <div className="@container/home min-w-0 flex-1 px-6 py-10 max-md:px-4 max-md:py-4">
          <div className="mx-auto max-w-4xl">
            <h1 className="pb-3 text-lg font-semibold max-md:hidden">Home</h1>
            {children}
          </div>
        </div>
        {people}
      </div>
    </div>
  )
}

function LineSkeletons() {
  return ["w-2/3", "w-1/2", "w-3/5"].map((width) => (
    <span key={width} className="flex h-5 items-center gap-2">
      <Skeleton className="size-5 rounded-full" />
      <Skeleton className={cn("h-3.5", width)} />
    </span>
  ))
}

export function HomeSkeleton() {
  return (
    <HomeFrame people={<PeopleColumnSkeleton />}>
      <div className={GRID}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={CARD}>
            <span className="flex h-5 items-center">
              <Skeleton className="h-3.5 w-1/3" />
            </span>
            <span className="flex flex-col gap-2">
              <LineSkeletons />
            </span>
          </div>
        ))}
      </div>
    </HomeFrame>
  )
}
