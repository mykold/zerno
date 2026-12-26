import { useNavigate } from "react-router"
import {
  HashIcon,
  MoreHorizontalIcon,
  PencilLineIcon,
  XIcon,
} from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  useDocHandle,
  useDocSelector,
  useDocument,
  useDocumentProgress,
} from "zerno-react"

import {
  SidebarMenuButton,
  SidebarMenuAction,
  useSidebar,
} from "@/components/ui/sidebar"
import type { ZernoChannel } from "@/service"
import { channelPath } from "@/lib/channel-link"
import { changeSettings } from "@/settings"
import { useUnread } from "@/hooks/messages"
import { useTypers } from "@/hooks/presence"
import { useAppContext } from "@/app-context"
import { TypingDots } from "@/components/typing-dots"
import { cn } from "cn"
import { ChannelIcon } from "@/components/channel-icon"
import { EmojiText } from "@/components/emoji"
import { UnreadBadge } from "@/components/unread-badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface ChannelProps {
  channelUrl: AutomergeUrl
  isSelected: boolean
  onChannelSelect: () => void
  onChannelClose: () => void
  isSaved?: boolean
}

// A channel can come from the network, so it is never waited for: the row
// shows its state until the channel is here, and keeps retrying meanwhile
export function Channel(props: ChannelProps) {
  const [channel] = useDocument<ZernoChannel>(props.channelUrl)
  const state = useDocumentProgress(props.channelUrl)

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
    <>
      <SidebarMenuButton isActive={isSelected} onClick={onChannelSelect}>
        <HashIcon />
        {name}
      </SidebarMenuButton>
      <Tooltip>
        <TooltipTrigger asChild>
          <SidebarMenuAction
            showOnHover
            aria-label="Close"
            onClick={onChannelClose}
          >
            <XIcon />
          </SidebarMenuAction>
        </TooltipTrigger>
        <TooltipContent side="right" className="text-xs">
          Close
        </TooltipContent>
      </Tooltip>
    </>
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
  channelUrl,
  channel,
  isSelected,
  isSaved,
  onChannelSelect,
}: LoadedChannelProps) {
  const { workspace } = useAppContext()
  const navigate = useNavigate()
  const { setOpenMobile } = useSidebar()
  const unread = useUnread(channelUrl)
  const typers = useTypers(useDocHandle<ZernoChannel>(channelUrl))
  const hasDraft = useDocSelector(workspace, (d) =>
    Boolean(d.drafts[channelUrl]?.content.trim())
  )
  const openDetails = () => {
    navigate(`${channelPath({ channelUrl })}?channel=channel`)
    changeSettings({ isChannelPaneOpen: true })
    setOpenMobile(false)
  }
  const isTyping = !isSelected && typers.length > 0
  const hasUnread = !isSelected && unread.count > 0
  const showsDraft = !isSelected && hasDraft

  return (
    <>
      <SidebarMenuButton
        isActive={isSelected}
        aria-current={isSelected ? "page" : undefined}
        className="group-hover/item:bg-sidebar-accent group-hover/item:text-sidebar-accent-foreground group-has-data-[state=open]/item:bg-sidebar-accent group-has-data-[state=open]/item:text-sidebar-accent-foreground"
        onClick={onChannelSelect}
        tooltip={channel.name}
      >
        <ChannelIcon
          icon={channel.icon}
          className={cn(
            !channel.icon && "group-data-[collapsible=icon]:hidden"
          )}
        />
        {!channel.icon && (
          <span className="hidden size-4 shrink-0 items-center justify-center font-semibold group-data-[collapsible=icon]:flex">
            <EmojiText text={initialOf(channel.name)} />
          </span>
        )}
        <span className={cn("truncate", hasUnread && "font-semibold")}>
          <EmojiText text={channel.name} />
        </span>
        {(isTyping || showsDraft || hasUnread) && (
          <span className="ml-auto flex shrink-0 items-center gap-1.5 group-hover/item:opacity-0 group-has-data-[state=open]/item:opacity-0 group-data-[collapsible=icon]:hidden">
            {isTyping && (
              <span
                role="img"
                aria-label={`${typers.length === 1 ? "Someone is" : `${typers.length} people are`} typing`}
              >
                <TypingDots />
              </span>
            )}
            {showsDraft && (
              <PencilLineIcon
                aria-label="Draft"
                className="size-3.5 text-muted-foreground"
              />
            )}
            {hasUnread && <UnreadBadge {...unread} />}
          </span>
        )}
      </SidebarMenuButton>
      {hasUnread && (
        <span
          className={cn(
            "pointer-events-none absolute top-0.5 right-0.5 hidden size-2 rounded-full ring-2 ring-sidebar group-data-[collapsible=icon]:block",
            unread.isMentioned ? "bg-red-500" : "bg-sidebar-foreground"
          )}
        />
      )}
      {!isSaved && (
        <SidebarMenuAction
          showOnHover
          aria-label="Channel details"
          className="transition-opacity hover:bg-transparent md:after:block"
          onClick={openDetails}
        >
          <MoreHorizontalIcon />
        </SidebarMenuAction>
      )}
    </>
  )
}
