import {
  LockIcon,
  SlidersHorizontalIcon,
  SmartphoneIcon,
  UserIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AdvancedTab } from "@/components/settings/advanced-tab"
import { DevicesTab } from "@/components/settings/devices-tab"
import { GeneralTab } from "@/components/settings/general-tab"
import { PrivacyTab } from "@/components/settings/privacy-tab"
import { ProfileTab } from "@/components/settings/profile-tab"
import { useIsMobile } from "@/hooks/use-mobile"
import {
  closeSettings,
  openSettings,
  useSettingsDialog,
  type SettingsTab,
} from "@/hooks/use-settings-dialog"
import { stopTour, useTour } from "@/hooks/use-tour"

interface Tab {
  value: SettingsTab
  title: string
  icon: LucideIcon
  content: React.ReactNode
}

const TABS: Tab[] = [
  {
    value: "general",
    title: "General",
    icon: SlidersHorizontalIcon,
    content: <GeneralTab />,
  },
  {
    value: "profile",
    title: "Profile",
    icon: UserIcon,
    content: <ProfileTab />,
  },
  {
    value: "privacy",
    title: "Privacy",
    icon: LockIcon,
    content: <PrivacyTab />,
  },
  {
    value: "devices",
    title: "Devices",
    icon: SmartphoneIcon,
    content: <DevicesTab />,
  },
  {
    value: "advanced",
    title: "Advanced",
    icon: WrenchIcon,
    content: <AdvancedTab />,
  },
]

/** Opened with {@link openSettings} from anywhere */
export function SettingsDialog() {
  const { isOpen, tab } = useSettingsDialog()
  const isTouring = useTour() !== undefined
  const isMobile = useIsMobile()

  const onOpenChange = (open: boolean) => {
    if (open) return
    if (isTouring) stopTour()
    closeSettings()
  }

  // The tour's card is outside the dialog and has to stay usable
  const keepForTour = (e: Event) => {
    if (isTouring) e.preventDefault()
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange} modal={!isTouring}>
      <DialogContent
        aria-describedby={undefined}
        data-tour="settings-dialog"
        className="flex h-[min(36rem,calc(100dvh-2rem))] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl"
        onOpenAutoFocus={keepForTour}
        onInteractOutside={keepForTour}
        onEscapeKeyDown={(e) => {
          // Escape in an inline editor cancels the edit, not the dialog
          if ((e.target as Element).closest("[data-inline-editor]")) {
            e.preventDefault()
          }
        }}
      >
        <Tabs
          value={tab}
          onValueChange={(tab) => openSettings(tab as SettingsTab)}
          orientation={isMobile ? "horizontal" : "vertical"}
          className="min-h-0 flex-1 gap-0"
        >
          <div className="flex shrink-0 flex-col gap-3 border-b p-3 md:w-44 md:border-r md:border-b-0 md:bg-muted/40">
            <DialogTitle className="px-1.5 text-lg font-semibold">
              Settings
            </DialogTitle>
            <TabsList
              variant="line"
              aria-label="Settings"
              className="w-full justify-start p-0 max-md:h-auto! max-md:gap-0"
            >
              {TABS.map(({ value, title, icon: Icon }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  data-tour={`tab-${value}`}
                  className="after:hidden max-md:min-w-0 max-md:flex-col max-md:px-0 max-md:py-1.5 max-md:text-[0.6875rem] md:h-8 md:flex-none md:gap-2 md:px-2 data-active:bg-muted!"
                >
                  <Icon />
                  {title}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {TABS.map(({ value, title, content }) => (
            <TabsContent
              key={value}
              value={value}
              forceMount
              className="min-h-0 min-w-0 overflow-y-auto p-4 data-[state=inactive]:hidden"
            >
              <h3 className="mb-3 text-base font-semibold max-md:sr-only">
                {title}
              </h3>
              {content}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
