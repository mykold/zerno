import { useEffect, useState } from "react"
import { useLocation } from "react-router"
import {
  SquarePenIcon,
  ChevronsUpDownIcon,
  CompassIcon,
  CopyIcon,
  SettingsIcon,
  SmartphoneIcon,
  UserIcon,
  Link2Icon,
  SunIcon,
  MoonIcon,
} from "lucide-react"
import { useDocSelector } from "zerno-react"
import { toast } from "sonner"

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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Dialog, DialogContent } from "@/components/ui/dialog"
import { useAppContext } from "@/app-context"
import { IdentityAvatar } from "@/components/identity-avatar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Channels } from "@/components/sidebar/channels"
import { ContactLabel } from "@/components/identifier"
import { Profile } from "@/components/profile"
import { startTour } from "@/components/tour"
import { useTheme } from "@/components/theme-provider"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import { OpenChannelPopover } from "./open-channel-popover"
import { CreateChannelPopover } from "./create-channel-popover"
import { DevicesDialog, SettingsDialog } from "./settings-dialog"

// MARK: AccountMenu

type AccountDialog = "profile" | "devices" | "settings"

function AccountMenu() {
  const { account, service } = useAppContext()
  const { theme, setTheme } = useTheme()
  const [dialog, setDialog] = useState<AccountDialog>()
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(undefined)
  }

  const copyAccountCode = async () => {
    try {
      const code = await service.workspaces.accountCode(account)
      await navigator.clipboard.writeText(code)
      toast.success("Account code copied to clipboard")
    } catch (e) {
      toast.error("Could not copy account code", {
        description: (e as Error).message,
      })
    }
  }

  const ThemeIcon = theme === "dark" ? SunIcon : MoonIcon

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <SidebarMenuButton
            aria-label="Account"
            data-tour="account"
            className="hover:bg-sidebar-accent data-[state=open]:bg-sidebar-accent"
          >
            <IdentityAvatar id={account} className="size-5" />
            <span className="truncate text-xs font-medium">
              <ContactLabel id={account} />
            </span>
            <ChevronsUpDownIcon className="ml-auto" />
          </SidebarMenuButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          side="top"
          align="start"
          className="w-(--radix-dropdown-menu-trigger-width) min-w-56"
        >
          <DropdownMenuItem onSelect={() => setDialog("profile")}>
            <UserIcon />
            Profile
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={copyAccountCode}>
            <CopyIcon />
            Copy account code
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("devices")}>
            <SmartphoneIcon />
            Devices
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onSelect={(e) => {
              // Stays open, so the theme can be compared
              e.preventDefault()
              setTheme(theme === "dark" ? "light" : "dark")
            }}
          >
            <ThemeIcon />
            {theme === "dark" ? "Light theme" : "Dark theme"}
            <DropdownMenuShortcut>D</DropdownMenuShortcut>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={startTour}>
            <CompassIcon />
            Show tour
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDialog("settings")}>
            <SettingsIcon />
            Settings
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={dialog === "profile"} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-sm">
          <Profile id={account} />
        </DialogContent>
      </Dialog>
      <DevicesDialog open={dialog === "devices"} onOpenChange={onOpenChange} />
      <SettingsDialog
        open={dialog === "settings"}
        onOpenChange={onOpenChange}
      />
    </>
  )
}

// MARK: AppSidebarFooter

function AppSidebarFooter() {
  return (
    <SidebarFooter className="bg-sidebar-accent/50">
      <SidebarMenu>
        <SidebarMenuItem>
          <AccountMenu />
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarFooter>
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
