import { useState } from "react"
import {
  HashIcon,
  TrashIcon,
  EditIcon,
  MoreHorizontalIcon,
  CopyIcon,
  ShareIcon,
  XIcon,
} from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import {
  Power,
  useDocument,
  useDocumentProgress,
  useGroupReconcile,
  usePower,
} from "zerno-react"

import {
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarMenuAction,
  SidebarMenuBadge,
} from "@/components/ui/sidebar"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import type { ZernoChannel } from "@/service"
import { useUnread } from "@/hooks/use-unread"
import { cn } from "cn"
import { EmojiText } from "@/components/emoji"
import { EditChannelSheet } from "./edit-channel-sheet"
import { GrantChannelSheet } from "./grant-channel-sheet"
import { Separator } from "@/components/ui/separator"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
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

export interface ChannelProps {
  url: AutomergeUrl
  isSelected: boolean
  onChannelSelect: () => void
  onChannelCopyUrl: () => void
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
  onChannelCopyUrl,
  onChannelClose,
}: LoadedChannelProps) {
  useGroupReconcile(channel.groupUrl)
  const canGrant = usePower(url)?.atLeast(Power.edit()) ?? false
  const unread = useUnread(url, channel)
  const hasUnread = !isSelected && unread.count > 0

  const [isChannelGranting, setIsChannelGranting] = useState(false)
  const [isChannelEditing, setIsChannelEditing] = useState(false)
  const [isChannelClosing, setIsChannelClosing] = useState(false)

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
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuAction
              showOnHover
              aria-label="Channel actions"
              className="transition-opacity hover:bg-transparent md:after:block"
            >
              <MoreHorizontalIcon />
            </SidebarMenuAction>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="bottom" align="start" className="w-50 p-2">
            <DropdownMenuItem onClick={onChannelCopyUrl}>
              <CopyIcon />
              Copy URL
            </DropdownMenuItem>
            {canGrant && (
              <DropdownMenuItem
                onClick={() => setIsChannelGranting(true)}
                className="text-blue-600 focus:bg-blue-500/10 focus:text-blue-600 focus:**:text-blue-600 dark:text-blue-400 dark:focus:bg-blue-500/20 dark:focus:text-blue-400 dark:focus:**:text-blue-400"
              >
                <ShareIcon />
                Grant power
              </DropdownMenuItem>
            )}
            <Separator className="mt-2 mb-2" />
            <DropdownMenuItem onClick={() => setIsChannelEditing(true)}>
              <EditIcon />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => setIsChannelClosing(true)}
            >
              <TrashIcon />
              Close
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
      <GrantChannelSheet
        url={url}
        open={isChannelGranting}
        setOpen={setIsChannelGranting}
      />
      <EditChannelSheet
        url={url}
        open={isChannelEditing}
        setOpen={setIsChannelEditing}
      />
      <Dialog open={isChannelClosing} onOpenChange={setIsChannelClosing}>
        <DialogContent showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>
              Close{" "}
              <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-base font-normal">
                #<EmojiText text={channel.name} />
              </span>
              ?
            </DialogTitle>
            <DialogDescription>
              The channel leaves your sidebar, but you stay a member. Open it
              again by its URL at any time, as long as you still have power over
              it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <DialogClose asChild>
              <Button variant="destructive" onClick={onChannelClose}>
                Close channel
              </Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
