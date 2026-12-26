import { SettingsIcon } from "lucide-react"

import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { openSettings } from "@/hooks/navigation"

export function SettingsItem() {
  return (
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
  )
}
