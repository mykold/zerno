import { HashIcon, MoreHorizontalIcon, XIcon } from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useDocument, useDocumentProgress } from "zerno-react"

import {
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarMenuBadge,
} from "@/components/ui/sidebar"
import type { ZernoChannel } from "@/service"
import { useUnread } from "@/hooks/use-unread"
import { cn } from "cn"
import { EmojiText } from "@/components/emoji"
import { ChannelMenu } from "@/components/channel/channel-menu"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface ChannelProps {
  url: AutomergeUrl
  isSelected: boolean
  onChannelSelect: () => void
  onChannelClose: () => void
}

// A channel can come from the network, so it is never waited for: the row
// shows its state until the channel is here, and keeps retrying meanwhile
export function Channel(props: ChannelProps) {
  const [channel] = useDocument<ZernoChannel>(props.url)
  const state = useDocumentProgress(props.url)

  if (!channel) {
    return <PendingChannel {...props} isUnavailable={state === "unavailable"} />
  }
  return <LoadedChannel {...props} channel={channel} />
}

interface PendingChannelProps extends ChannelProps {
  isUnavailable: boolean
}

function PendingChannel({
  isSelected,
  isUnavailable,
  onChannelSelect,
  onChannelClose,
}: PendingChannelProps) {
  let name = (
    <>
      <Skeleton className="h-4 w-3/5" />
      <span className="sr-only">Loading channel</span>
    </>
  )
  if (isUnavailable) {
    name = <span className="truncate text-muted-foreground">Unavailable</span>
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton isActive={isSelected} onClick={onChannelSelect}>
        <HashIcon />
        {name}
      </SidebarMenuButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <SidebarMenuAction
            showOnHover
            aria-label="Close channel"
            onClick={onChannelClose}
          >
            <XIcon />
          </SidebarMenuAction>
        </TooltipTrigger>
        <TooltipContent side="right" className="text-xs">
          Close channel
        </TooltipContent>
      </Tooltip>
    </SidebarMenuItem>
  )
}

const segmenter = new Intl.Segmenter()

function initialOf(name: string) {
  const first = [...segmenter.segment(name.trim())][0]
  return first?.segment.toUpperCase() ?? "#"
}

interface LoadedChannelProps extends ChannelProps {
  channel: ZernoChannel
}

function LoadedChannel({
  url,
  channel,
  isSelected,
  onChannelSelect,
}: LoadedChannelProps) {
  const unread = useUnread(url, channel)
  const hasUnread = !isSelected && unread.count > 0

  return (
    <>
      <SidebarMenuItem className="group/item">
        <SidebarMenuButton
          isActive={isSelected}
          aria-current={isSelected ? "page" : undefined}
          className="group-hover/item:bg-sidebar-accent group-hover/item:text-sidebar-accent-foreground group-has-data-[state=open]/item:bg-sidebar-accent group-has-data-[state=open]/item:text-sidebar-accent-foreground"
          onClick={onChannelSelect}
          tooltip={channel.name}
        >
          <HashIcon className="group-data-[collapsible=icon]:hidden" />
          <span className="hidden size-4 shrink-0 items-center justify-center font-semibold group-data-[collapsible=icon]:flex">
            <EmojiText text={initialOf(channel.name)} />
          </span>
          <span className={cn("truncate", hasUnread && "font-semibold")}>
            <EmojiText text={channel.name} />
          </span>
        </SidebarMenuButton>
        {hasUnread && (
          <span
            className={cn(
              "pointer-events-none absolute top-0.5 right-0.5 hidden size-2 rounded-full ring-2 ring-sidebar group-data-[collapsible=icon]:block",
              unread.isMentioned ? "bg-red-500" : "bg-sidebar-foreground"
            )}
          />
        )}
        {hasUnread && (
          <SidebarMenuBadge
            aria-label={`${unread.count}${unread.hasMore ? "+" : ""} unread`}
            className={cn(
              "rounded-full group-hover/item:opacity-0 group-has-data-[state=open]/item:opacity-0",
              unread.isMentioned
                ? "bg-red-500 text-white peer-hover/menu-button:text-white"
                : "bg-sidebar-accent"
            )}
          >
            {unread.isMentioned && "@"}
            {unread.count > 99 ? 99 : unread.count}
            {(unread.count > 99 || unread.hasMore) && "+"}
          </SidebarMenuBadge>
        )}
        <ChannelMenu url={url} channel={channel}>
          <SidebarMenuAction
            showOnHover
            aria-label="Channel actions"
            className="transition-opacity hover:bg-transparent md:after:block"
          >
            <MoreHorizontalIcon />
          </SidebarMenuAction>
        </ChannelMenu>
      </SidebarMenuItem>
    </>
  )
}
