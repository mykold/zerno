import { Link } from "react-router"
import { Link2Icon, PencilLineIcon, SquarePenIcon } from "lucide-react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { MentionLabels } from "@/components/mention"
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
import { Skeleton } from "@/components/ui/skeleton"
import { UnreadBadge } from "@/components/unread-badge"
import { useNames } from "@/hooks/accounts"
import { useChannelUrls } from "@/hooks/channels"
import {
  useRecentChannels,
  useUnread,
  type RecentChannel,
} from "@/hooks/messages"
import { useIsMobile } from "@/hooks/use-mobile"
import { channelPath } from "@/lib/channel-link"
import { messageText } from "@/service"
import { formatTimestamp } from "@/utilities"
import { cn } from "cn"

const SHOWN_CHANNELS = 6

/** What is on the screen until a channel is picked */
export function Home() {
  const isMobile = useIsMobile()
  const channelUrls = useChannelUrls()

  // On phones the channel list takes the whole screen
  if (isMobile) return null
  if (channelUrls.length === 0) return <NoChannels />
  return <RecentChannels />
}

// MARK: NoChannels

function NoChannels() {
  return (
    <Empty className="h-dvh w-full">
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
  const channels = useRecentChannels()
  // The order comes from the messages, so the rows wait for the first of them
  const isKnown = channels.some(({ message }) => message)
  const isLoading = channels.some(({ isLoading }) => isLoading)
  if (channels.length === 0 || (isLoading && !isKnown)) return <HomeSkeleton />

  return (
    <HomeFrame>
      <ul className="flex flex-col gap-0.5">
        {channels.slice(0, SHOWN_CHANNELS).map((recent) => (
          <li key={recent.channelUrl}>
            <RecentRow {...recent} />
          </li>
        ))}
      </ul>
    </HomeFrame>
  )
}

function RecentRow({ channelUrl, channel, message, isLoading }: RecentChannel) {
  const unread = useUnread(channelUrl)
  const hasUnread = unread.count > 0

  return (
    <Link
      to={channelPath({ channelUrl })}
      className="flex items-center gap-3 rounded-lg px-3 py-2.5 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <ChannelIcon icon={channel.icon} className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-3">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-sm",
              hasUnread ? "font-semibold" : "font-medium"
            )}
          >
            <EmojiText text={channel.name} />
          </span>
          {message && <RecentTime timestamp={message.createdAt} />}
        </span>
        <span className="flex h-5 items-center gap-3">
          <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
            <Preview
              channelUrl={channelUrl}
              message={message}
              isLoading={isLoading}
            />
          </span>
          {hasUnread && <UnreadBadge {...unread} />}
        </span>
      </span>
    </Link>
  )
}

function RecentTime({ timestamp }: { timestamp: number }) {
  const { date, time } = formatTimestamp(timestamp)
  return (
    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
      {date ?? time}
    </span>
  )
}

type PreviewProps = Omit<RecentChannel, "channel">

function Preview({ channelUrl, message, isLoading }: PreviewProps) {
  const { workspace, account } = useAppContext()
  const nameOf = useNames()
  const draft = useDocSelector(workspace, (d) =>
    d.drafts[channelUrl]?.content.trim()
  )

  if (draft) {
    return (
      <>
        <PencilLineIcon
          aria-label="Draft"
          className="mr-1.5 inline size-3.5 align-[-2px]"
        />
        <EmojiText text={draft} />
      </>
    )
  }
  if (isLoading) return <Skeleton className="inline-block h-3.5 w-2/3" />
  if (!message) return "No messages yet"

  let author = nameOf(message.author)
  if (message.author === account) author = "You"
  return (
    <>
      <EmojiText text={author} />
      {": "}
      <MentionLabels content={messageText(message)} />
    </>
  )
}

// MARK: HomeSkeleton

function HomeFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="h-dvh w-full overflow-y-auto bg-background px-6 pt-[18dvh] pb-6 max-md:hidden">
      <div className="mx-auto max-w-lg">
        <h1 className="px-3 pb-3 text-lg font-semibold">Recent</h1>
        {children}
      </div>
    </div>
  )
}

export function HomeSkeleton() {
  return (
    <HomeFrame>
      <div className="flex flex-col gap-0.5">
        {[0, 1, 2].map((i) => (
          <div key={i} className="flex items-center gap-3 px-3 py-2.5">
            <Skeleton className="size-10 rounded-lg" />
            <div className="flex h-10.5 flex-1 flex-col justify-center gap-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3.5 w-2/3" />
            </div>
          </div>
        ))}
      </div>
    </HomeFrame>
  )
}
