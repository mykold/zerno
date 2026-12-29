import { SidebarProvider } from "@/components/ui/sidebar"
import { SettingsDialog } from "@/components/settings/settings-dialog"
import { TooltipProvider } from "@/components/ui/tooltip"
import { HasRoomContext, useHasRoom, useThemeEditing } from "@/hooks/navigation"
import { cn } from "cn"

export interface LayoutProps {
  sidebar: React.ReactNode
  /** Not while it still loads */
  hasAccount?: boolean
  children: React.ReactNode
}

export default function Layout({ sidebar, hasAccount, children }: LayoutProps) {
  const { ref, hasRoom } = useHasRoom<HTMLElement>()
  const isEditingTheme = useThemeEditing() !== undefined

  return (
    <TooltipProvider delayDuration={300}>
      <HasRoomContext value={hasRoom}>
        <SidebarProvider
          className={cn(
            isEditingTheme && "max-md:[--app-height:50dvh] md:pr-80"
          )}
        >
          {sidebar}
          <main ref={ref} className="w-full min-w-0 flex-1">
            {children}
          </main>
        </SidebarProvider>
      </HasRoomContext>
      <SettingsDialog hasAccount={hasAccount} />
    </TooltipProvider>
  )
}
