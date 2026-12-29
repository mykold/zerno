import {
  HardDriveIcon,
  LockIcon,
  PaletteIcon,
  SlidersHorizontalIcon,
  SmartphoneIcon,
  UserIcon,
  WrenchIcon,
  type LucideIcon,
} from "lucide-react"

import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { AdvancedTab } from "@/components/settings/advanced-tab"
import { AppearanceTab } from "@/components/settings/appearance-tab"
import { DevicesTab } from "@/components/settings/devices-tab"
import { GeneralTab } from "@/components/settings/general-tab"
import { PrivacyTab } from "@/components/settings/privacy-tab"
import { ProfileTab } from "@/components/settings/profile-tab"
import { THEME_EDITOR_ID } from "@/lib/theme"
import { StorageTab } from "@/components/settings/storage-tab"
import { useIsMobile } from "@/hooks/use-mobile"
import {
  closeSettings,
  openSettings,
  type SettingsTab,
  stopTour,
  useSettingsDialog,
  useTour,
} from "@/hooks/navigation"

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
    value: "appearance",
    title: "Appearance",
    icon: PaletteIcon,
    content: <AppearanceTab />,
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
    value: "storage",
    title: "Storage",
    icon: HardDriveIcon,
    content: <StorageTab />,
  },
  {
    value: "advanced",
    title: "Advanced",
    icon: WrenchIcon,
    content: <AdvancedTab />,
  },
]

// What works before the account is open, and helps when it does not open
const START_TABS: Tab[] = [
  TABS[0],
  { ...TABS[1], content: <AppearanceTab hasAccount={false} /> },
  { ...TABS[TABS.length - 1], content: <AdvancedTab hasAccount={false} /> },
]

export interface SettingsDialogProps {
  hasAccount?: boolean
}

/** Opened with {@link openSettings} from anywhere */
export function SettingsDialog({ hasAccount = true }: SettingsDialogProps) {
  const { isOpen, tab } = useSettingsDialog()
  const isTouring = useTour() !== undefined
  const isMobile = useIsMobile()
  const tabs = hasAccount ? TABS : START_TABS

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
        onCloseAutoFocus={(e) => {
          const editor = document.getElementById(THEME_EDITOR_ID)
          if (!editor) return
          e.preventDefault()
          editor.focus()
        }}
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
              {tabs.map(({ value, title, icon: Icon }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  data-tour={`tab-${value}`}
                  className="after:hidden max-md:h-10 max-md:min-w-0 max-md:px-0 md:h-8 md:flex-none md:gap-2 md:px-2 data-active:bg-muted! max-md:[&_svg]:size-5!"
                >
                  <Icon />
                  <span className="max-md:sr-only">{title}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          {tabs.map(({ value, title, content }) => (
            <TabsContent
              key={value}
              value={value}
              forceMount
              className="min-h-0 min-w-0 overflow-y-auto p-4 data-[state=inactive]:hidden"
            >
              <h3 className="mb-3 text-base font-semibold">{title}</h3>
              {content}
            </TabsContent>
          ))}
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
