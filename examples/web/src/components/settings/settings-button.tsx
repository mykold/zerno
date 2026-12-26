import { SettingsIcon } from "lucide-react"

import { SettingsDialog } from "@/components/settings/settings-dialog"
import { Button } from "@/components/ui/button"
import { TooltipProvider } from "@/components/ui/tooltip"
import { openSettings } from "@/hooks/navigation"

/** For a screen that stands in the way of the account */
export function SettingsButton() {
  return (
    <TooltipProvider delayDuration={300}>
      <Button variant="outline" onClick={() => openSettings("advanced")}>
        <SettingsIcon />
        Settings
      </Button>
      <SettingsDialog hasAccount={false} />
    </TooltipProvider>
  )
}
