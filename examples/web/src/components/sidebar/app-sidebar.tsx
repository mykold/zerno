import { useEffect } from "react"
import { useLocation } from "react-router"
import { Link2Icon, SettingsIcon, SquarePenIcon } from "lucide-react"
import { useDocSelector } from "zerno-react"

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
import { IdentityAvatar } from "@/components/identity-avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Channels } from "@/components/sidebar/channels"
import { ContactLabel } from "@/components/identifier"
import { useProfile } from "@/hooks/use-profiles"
import { useRelayConnected, useRelayOffline } from "@/hooks/use-relay-connected"
import { openSettings } from "@/hooks/use-settings-dialog"
import { DEFAULT_PRIVACY } from "@/service"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import { OpenChannelPopover } from "./open-channel-popover"
import { CreateChannelPopover } from "./create-channel-popover"

// MARK: AppSidebarFooter

function AppSidebarFooter() {
  const { account } = useAppContext()
  const hasName = Boolean(useProfile(account)?.name)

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
            <IdentityAvatar id={account} className="size-8 shrink-0" />
            <span className="sr-only">Your profile:</span>
            <div className="flex min-w-0 flex-col text-left leading-tight">
              <span className="truncate text-sm font-medium">
                {hasName ? <ContactLabel id={account} /> : "Set your name"}
              </span>
              <OwnStatus />
            </div>
          </SidebarMenuButton>
        </SidebarMenuItem>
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

// MARK: OwnStatus

/** What others see of you right now */
function OwnStatus() {
  const { workspace, service } = useAppContext()
  const privacy = useDocSelector(workspace, (d) => d.privacy) ?? DEFAULT_PRIVACY
  const isConnected = useRelayConnected()
  const hasLostRelay = useRelayOffline()

  let status = "Connecting"
  if (hasLostRelay || service.relays.length === 0) status = "Offline"
  if (isConnected) status = privacy.online ? "Online" : "Hidden from others"

  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {status === "Online" && (
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-online" />
      )}
      <span className="truncate">{status}</span>
    </span>
  )
}

// MARK: AppSidebar

export function AppSidebar() {
  const { workspace } = useAppContext()
  const channels = useDocSelector(workspace, (d) => d.channels)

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
            </SidebarMenu>
          </SidebarGroup>
          <nav aria-label="Channels">
            <Channels urls={channels ?? []} />
          </nav>
        </ScrollArea>
      </SidebarContent>
      <AppSidebarFooter />
    </Sidebar>
  )
}
