import { Fragment } from "react"
import {
  BellIcon,
  BellOffIcon,
  CheckCheckIcon,
  LinkIcon,
  MoreHorizontalIcon,
  UserPlusIcon,
  UsersIcon,
} from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import {
  ActionIcon,
  ActionSheet,
  type MenuAction,
} from "@/components/action-sheet"
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@/components/ui/context-menu"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { CLOSE_CHANNEL } from "@/components/close-channel"
import { SidebarMenuAction, useSidebar } from "@/components/ui/sidebar"
import { useIsTouch } from "@/hooks/browser"
import { useCanWrite, useCloseChannel } from "@/hooks/channels"
import { useDetails } from "@/hooks/navigation"
import { setNotifyAbout, useNotifyAbout } from "@/hooks/notifications"
import { channelLink } from "@/lib/channel-link"
import type { ZernoChannel } from "@/service"

interface ChannelActionsArgs {
  channelUrl: AutomergeUrl
  name: string
  hasUnread: boolean
}

function useChannelActions({
  channelUrl,
  name,
  hasUnread,
}: ChannelActionsArgs): MenuAction[] {
  const { service, workspace, account } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl)
  const canWrite = useCanWrite(channelUrl)
  const closeChannel = useCloseChannel()
  const details = useDetails(channelUrl)
  const isMuted = useNotifyAbout(channelUrl) === "nothing"
  const { setOpenMobile } = useSidebar()

  const markRead = async () => {
    const until = await service.messages.newestOfOthers(channel!, account)
    service.channelList.markRead({ workspace, channelUrl, until })
  }
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(channelLink({ channelUrl }))
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not copy the link", { description })
      return
    }
    toast.success("Link copied")
  }
  const openDetails = (name: "channel" | "add") => {
    details.open({ name })
    setOpenMobile(false)
  }

  return [
    {
      label: "Mark as read",
      icon: CheckCheckIcon,
      onSelect: markRead,
      disabled: !hasUnread,
    },
    {
      label: isMuted ? "Unmute" : "Mute",
      icon: isMuted ? BellIcon : BellOffIcon,
      onSelect: () =>
        setNotifyAbout(channelUrl, isMuted ? undefined : "nothing"),
    },
    { label: "Copy link", icon: LinkIcon, onSelect: copyLink },
    {
      label: "Add people",
      icon: UserPlusIcon,
      onSelect: () => openDetails("add"),
      disabled: !canWrite,
    },
    {
      label: details.view ? "Close details" : "Open details",
      icon: UsersIcon,
      onSelect: details.view ? details.close : () => openDetails("channel"),
    },
    {
      ...CLOSE_CHANNEL,
      onSelect: () => closeChannel({ channelUrl, name }),
    },
  ]
}

export interface ChannelMenuProps extends ChannelActionsArgs {
  isSheetOpen: boolean
  setSheetOpen: (open: boolean) => void
  /** The row, a right click on it opens the menu too */
  children: React.ReactNode
}

/** What you can do with a channel without opening it */
export function ChannelMenu({
  isSheetOpen,
  setSheetOpen,
  children,
  ...channel
}: ChannelMenuProps) {
  const isTouch = useIsTouch()
  const actions = useChannelActions(channel)

  if (isTouch) {
    return (
      <>
        {children}
        <SidebarMenuAction
          aria-label="Channel menu"
          onClick={() => setSheetOpen(true)}
        >
          <MoreHorizontalIcon />
        </SidebarMenuAction>
        <ActionSheet
          title={channel.name}
          actions={actions}
          open={isSheetOpen}
          setOpen={setSheetOpen}
        />
      </>
    )
  }

  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
        <ContextMenuContent className="w-44">
          {actions.map((action) => (
            <Fragment key={action.label}>
              {action.variant && <ContextMenuSeparator />}
              <ContextMenuItem
                variant={action.variant}
                onSelect={action.onSelect}
                disabled={action.disabled}
              >
                <ActionIcon action={action} />
                {action.label}
              </ContextMenuItem>
            </Fragment>
          ))}
        </ContextMenuContent>
      </ContextMenu>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuAction
            showOnHover
            aria-label="Channel menu"
            className="transition-opacity hover:bg-transparent md:after:block"
          >
            <MoreHorizontalIcon />
          </SidebarMenuAction>
        </DropdownMenuTrigger>
        <DropdownMenuContent side="right" className="w-44">
          {actions.map((action) => (
            <Fragment key={action.label}>
              {action.variant && <DropdownMenuSeparator />}
              <DropdownMenuItem
                variant={action.variant}
                onSelect={action.onSelect}
                disabled={action.disabled}
              >
                <ActionIcon action={action} />
                {action.label}
              </DropdownMenuItem>
            </Fragment>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  )
}
