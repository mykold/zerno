import { useEffect } from "react"
import { Link, useLocation, useNavigate } from "react-router"
import {
  BellOffIcon,
  HouseIcon,
  Link2Icon,
  SearchIcon,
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
import { OnlyDevice } from "@/components/only-device"
import { OwnStatus } from "@/components/own-status"
import { ShortcutKeys } from "@/components/shortcut-keys"
import { useProfile } from "@/hooks/accounts"
import { useChannelUrls, useSavedUrl } from "@/hooks/channels"
import { useIsMuted } from "@/hooks/notifications"
import {
  openSearch,
  openSettings,
  HOME_PATH,
  useIsChannelList,
  useSelectedChannelUrl,
  useThemeEditing,
} from "@/hooks/navigation"
import { channelPath } from "@/lib/channel-link"
import { changeSettings } from "@/settings"
import { OpenChannelPopover } from "./open-channel-popover"
import { CreateChannelPopover } from "./create-channel-popover"
import { SettingsItem } from "./settings-item"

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
        <SettingsItem />
      </SidebarMenu>
    </SidebarFooter>
  )
}

// MARK: SavedItem

function SavedItem() {
  const navigate = useNavigate()
  const channelUrl = useSavedUrl()
  const isSelected = useSelectedChannelUrl() === channelUrl
  if (!channelUrl) return null

  return (
    <SidebarMenuItem className="group/item">
      <Channel
        channelUrl={channelUrl}
        isSelected={isSelected}
        onChannelSelect={() => navigate(channelPath({ channelUrl }))}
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
  // It would cover the app that the editor changes
  const themeEditing = useThemeEditing()
  useEffect(() => {
    if (themeEditing) setOpenMobile(false)
  }, [themeEditing, setOpenMobile])

  const isInline = useIsChannelList()
  const isHome = !useSelectedChannelUrl() && !isInline

  return (
    <Sidebar
      collapsible={isInline ? "none" : "icon"}
      className="overflow-hidden whitespace-nowrap max-md:h-(--app-height) max-md:w-full"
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
          {isInline && channelUrls.length > 0 && (
            <OnlyDevice className="m-2 mb-0" />
          )}
          <SidebarGroup>
            <SidebarMenu>
              {(!isMobile || channelUrls.length > 0) && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    tooltip="Home"
                    isActive={isHome}
                    className="hover:bg-sidebar-accent"
                  >
                    <Link
                      to={HOME_PATH}
                      aria-current={isHome ? "page" : undefined}
                      onClick={() => setOpenMobile(false)}
                    >
                      <HouseIcon />
                      <span>Home</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              <SidebarMenuItem>
                <SidebarMenuButton
                  tooltip="Search"
                  data-tour="search-everywhere"
                  className="hover:bg-sidebar-accent"
                  onClick={openSearch}
                >
                  <SearchIcon />
                  <span className="flex-1">Search</span>
                  <span className="group-data-[collapsible=icon]:hidden max-md:hidden">
                    <ShortcutKeys name="search" />
                  </span>
                </SidebarMenuButton>
              </SidebarMenuItem>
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
