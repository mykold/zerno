import { useEffect, useState } from "react"
import { useLocation } from "react-router"
import {
  SquarePenIcon,
  CopyIcon,
  Link2Icon,
  SunIcon,
  MoonIcon,
} from "lucide-react"
import { encodeContactCard } from "zerno-core"
import { useDocSelector } from "zerno-react"
import { toast } from "sonner"
import { ContactCard } from "@automerge/automerge-repo-keyhive"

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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAppContext } from "@/app-context"
import { IdentityAvatar } from "@/components/identity-avatar"
import { Button } from "@/components/ui/button"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Channels } from "@/components/sidebar/channels"
import { Identifier } from "@/components/identifier"
import { useTheme } from "@/components/theme-provider"
import { useSelectedChannelUrl } from "@/hooks/use-selected-channel-url"
import { OpenChannelPopover } from "./open-channel-popover"
import { CreateChannelPopover } from "./create-channel-popover"
import { SettingsDialog } from "./settings-dialog"

// MARK: ThemeTooltip

function ThemeTooltip() {
  const { theme, setTheme } = useTheme()

  const toggleTheme = () => void setTheme(theme === "dark" ? "light" : "dark")
  const ThemeIcon = theme === "dark" ? SunIcon : MoonIcon

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle theme"
          onClick={toggleTheme}
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
        >
          <ThemeIcon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="flex items-center gap-2 text-xs">
        Toggle theme
        <kbd className="inline-flex h-5 items-center rounded border bg-muted px-1.5 font-mono text-[10px] font-medium text-muted-foreground">
          D
        </kbd>
      </TooltipContent>
    </Tooltip>
  )
}

// MARK: CopyContactCardTooltip

function CopyContactCardTooltip({ contactCard }: { contactCard: ContactCard }) {
  const onCopyContactCardClick = async () => {
    await navigator.clipboard.writeText(encodeContactCard(contactCard))
    toast.success("Contact card copied to clipboard")
  }

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground"
          aria-label="Copy contact card"
          onClick={onCopyContactCardClick}
        >
          <CopyIcon className="size-4" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        Copy contact card
      </TooltipContent>
    </Tooltip>
  )
}

// MARK: AppSidebarFooter

function AppSidebarFooter() {
  const { service } = useAppContext()

  const [id] = useState(() => service.zerno.identity.id("string"))
  const [contactCard] = useState(() => service.zerno.identity.contactCard())

  return (
    <SidebarFooter className="bg-sidebar-accent/50">
      <div className="flex items-center gap-2 group-data-[collapsible=icon]:justify-center">
        <IdentityAvatar id={id} className="h-6 w-6" />
        <Identifier
          id={id}
          className="text-xs group-data-[collapsible=icon]:hidden"
        />
        <div className="ml-auto flex items-center gap-1 group-data-[collapsible=icon]:hidden">
          <ThemeTooltip />
          <CopyContactCardTooltip contactCard={contactCard} />
          <SettingsDialog />
        </div>
      </div>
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
      // Labels clip instead of wrapping while the width animates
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
                  <SidebarMenuButton className="hover:bg-sidebar-accent">
                    <SquarePenIcon />
                    Create channel
                  </SidebarMenuButton>
                </CreateChannelPopover>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <OpenChannelPopover>
                  <SidebarMenuButton className="hover:bg-sidebar-accent">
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
