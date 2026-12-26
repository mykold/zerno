import { useEffect } from "react"
import { useLocation, useNavigate } from "react-router"
import {
  BellOffIcon,
  Link2Icon,
  SettingsIcon,
  SquarePenIcon,
} from "lucide-react"

import {
  SidebarTrigger,
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarMenu,
  SidebarHeader,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarGroup,
  useSidebar,
} from "@/components/ui/sidebar"
import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Channels } from "@/components/sidebar/channels"
import { Channel } from "@/components/sidebar/channels/channel"
import { AccountName } from "@/components/account-name"
import { OwnStatus } from "@/components/own-status"
import { useProfile } from "@/hooks/accounts"
import { useChannelUrls, useSavedUrl } from "@/hooks/channels"
import { useIsMuted } from "@/hooks/notifications"
import { openSettings, useSelectedChannelUrl } from "@/hooks/navigation"
import { channelPath } from "@/lib/channel-link"
import { changeSettings } from "@/settings"
import { OpenChannelPopover } from "./open-channel-popover"
import { CreateChannelPopover } from "./create-channel-popover"

// MARK: AppSidebarFooter

function AppSidebarFooter() {
  const { account } = useAppContext()
  const hasName = Boolean(useProfile(account)?.name)
  const isMuted = useIsMuted()

  return (
    <SidebarFooter className="bg-sidebar-accent/50 p-2">
      <SidebarMenu className="flex-row items-center gap-1 group-data-[collapsible=icon]:flex-col">
        <SidebarMenuItem className="min-w-0 flex-1">
          <SidebarMenuButton
            tooltip="Your profile"
            data-tour="profile"
            className="h-11 gap-2.5 px-2 group-data-[collapsible=icon]:p-1!"
            onClick={() => openSettings("profile")}
          >
            <AccountAvatar id={account} className="size-8 shrink-0" />
            <span className="sr-only">Your profile:</span>
            <div className="flex min-w-0 flex-col text-left leading-tight">
              <span className="truncate text-sm font-medium">
                {hasName ? <AccountName id={account} /> : "Set your name"}
              </span>
              <OwnStatus />
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
        {isMuted && (
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip="Muted, click to unmute"
              aria-label="Unmute notifications"
              className="size-11 justify-center text-muted-foreground [&_svg]:size-5"
              onClick={() => changeSettings({ isMuted: false })}
            >
              <BellOffIcon />
            </SidebarMenuButton>
          </SidebarMenuItem>
        )}
        <SidebarMenuItem>
          <SidebarMenuButton
            tooltip="Settings"
            aria-label="Settings"
            data-tour="settings"
            className="size-11 justify-center [&_svg]:size-5"
            onClick={() => openSettings("general")}
          >
            <SettingsIcon />
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
  )
}

// MARK: SavedItem

function SavedItem() {
  const { service, workspace } = useAppContext()
  const navigate = useNavigate()
  const channelUrl = useSavedUrl()
  const isSelected = useSelectedChannelUrl() === channelUrl
  if (!channelUrl) return null

  return (
    <SidebarMenuItem className="group/item">
      <Channel
        channelUrl={channelUrl}
        isSaved
        isSelected={isSelected}
        onChannelSelect={() => navigate(channelPath({ channelUrl }))}
        onChannelClose={() =>
          service.channelList.close({ workspace, channelUrl })
        }
      />
    </SidebarMenuItem>
  )
}

// MARK: AppSidebar

export function AppSidebar() {
  const channelUrls = useChannelUrls()
  const { pathname } = useLocation()
  const { isMobile, setOpenMobile } = useSidebar()
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile])

  // On phones the channel list is the screen until a channel is picked
  const selectedChannelUrl = useSelectedChannelUrl()
  const isInline = isMobile && !selectedChannelUrl

  return (
    <Sidebar
      collapsible={isInline ? "none" : "icon"}
      className="overflow-hidden whitespace-nowrap max-md:h-dvh max-md:w-full"
    >
      <SidebarHeader className="flex h-12 shrink-0 flex-row items-center gap-2 border-b px-2 group-data-[collapsible=icon]:justify-center">
        <a
          href="https://github.com/mykold/zerno"
          target="_blank"
          rel="noopener noreferrer"
          className="truncate rounded-sm text-base font-semibold group-data-[collapsible=icon]:hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          zerno-web
        </a>
        {!isInline && (
          <SidebarTrigger className="ml-auto group-data-[collapsible=icon]:ml-0" />
        )}
      </SidebarHeader>
      <SidebarContent>
        <ScrollArea className="min-h-0 flex-1">
          <SidebarGroup>
            <SidebarMenu>
              <SidebarMenuItem>
                <CreateChannelPopover>
                  <SidebarMenuButton
                    data-tour="create-channel"
                    className="hover:bg-sidebar-accent"
                  >
                    <SquarePenIcon />
                    Create channel
                  </SidebarMenuButton>
                </CreateChannelPopover>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <OpenChannelPopover>
                  <SidebarMenuButton
                    data-tour="open-channel"
                    className="hover:bg-sidebar-accent"
                  >
                    <Link2Icon />
                    Open channel
                  </SidebarMenuButton>
                </OpenChannelPopover>
              </SidebarMenuItem>
              <SavedItem />
            </SidebarMenu>
          </SidebarGroup>
          <nav aria-label="Channels" data-tour="channels">
            <Channels channelUrls={channelUrls} />
          </nav>
        </ScrollArea>
      </SidebarContent>
      <AppSidebarFooter />
    </Sidebar>
  )
}
