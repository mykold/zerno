import { useEffect, useState, useSyncExternalStore } from "react"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { BuildVersion } from "@/components/build-version"
import { InstallItem } from "@/components/install-item"
import { Setting } from "@/components/settings/setting"
import { useTheme } from "@/components/theme-provider"
import { useInstall } from "@/hooks/install"
import { askToNotify, canNotify, notifyPermission } from "@/hooks/notifications"
import { startTour } from "@/hooks/navigation"
import { desktop, isDesktopApp } from "@/lib/desktop"
import {
  changeSettings,
  LOAD_LIMITS,
  onSettingsChange,
  settings,
  type LoadLimit,
} from "@/settings"

const THEMES = ["light", "dark", "system"] as const
const THEME_ICONS = {
  light: <SunIcon />,
  dark: <MoonIcon />,
  system: <MonitorIcon />,
}
const SCALES = [80, 90, 100, 110, 120]

export function GeneralTab() {
  const { sound, notifications, scale, loadLimit } = useSyncExternalStore(
    onSettingsChange,
    () => settings
  )
  const { theme, setTheme } = useTheme()
  const install = useInstall()

  const isBlocked = canNotify && notifyPermission() === "denied"

  const turnNotifications = async (on: boolean) => {
    if (on) on = (await askToNotify()) === "granted"
    changeSettings({ notifications: on })
  }

  return (
    <div className="grid gap-1">
      {install && (
        <InstallItem install={install} variant="muted" className="mb-1" />
      )}

      <Setting title="Theme" wraps tour="theme">
        <Choice
          label="Theme"
          value={theme}
          options={THEMES}
          onChange={setTheme}
          show={(theme) => THEME_ICONS[theme]}
          describe={(theme) => theme[0].toUpperCase() + theme.slice(1)}
        />
      </Setting>

      <Setting title="Interface size" about="Text, buttons and spacing" wraps>
        <Choice
          label="Interface size"
          value={scale}
          options={SCALES}
          onChange={(scale) => changeSettings({ scale })}
          show={(scale) => `${scale}%`}
        />
      </Setting>

      {canNotify && (
        <Setting
          title="Notifications"
          about={
            isBlocked
              ? "Blocked in the browser settings"
              : "Shown by the system while Zerno is in the background"
          }
          htmlFor="settings-notifications"
          tour="notifications"
        >
          <Switch
            id="settings-notifications"
            checked={notifications}
            disabled={isBlocked}
            onCheckedChange={turnNotifications}
          />
        </Setting>
      )}

      <Setting
        title="Sound"
        about="When a message arrives in the background"
        htmlFor="settings-sound"
      >
        <Switch
          id="settings-sound"
          checked={sound}
          onCheckedChange={(sound) => changeSettings({ sound })}
        />
      </Setting>

      <Setting
        title="Load files automatically"
        about="Photos and files up to this size, larger ones wait for a tap"
        wraps
      >
        <Choice
          label="Load files automatically up to"
          value={loadLimit}
          options={LOAD_LIMITS}
          onChange={(loadLimit: LoadLimit) => changeSettings({ loadLimit })}
          show={(limit) => `${limit} MB`}
        />
      </Setting>

      {isDesktopApp && <AutostartSetting />}

      <Setting title="Tour" about="Shows where things are">
        <Button variant="outline" size="sm" onClick={startTour}>
          Show tour
        </Button>
      </Setting>

      <BuildVersion className="mt-3" />
    </div>
  )
}

// MARK: AutostartSetting

function AutostartSetting() {
  const [isOn, setIsOn] = useState<boolean>()

  useEffect(() => {
    desktop.startsWithSystem().then(setIsOn, console.error)
  }, [])

  const turn = async (on: boolean) => {
    try {
      await desktop.setStartsWithSystem(on)
      setIsOn(on)
    } catch (e) {
      toast.error("Could not change it", { description: String(e) })
    }
  }

  return (
    <Setting
      title="Start with Windows"
      about="In the tray, so messages reach you without the window"
      htmlFor="settings-autostart"
    >
      <Switch
        id="settings-autostart"
        checked={isOn ?? false}
        disabled={isOn === undefined}
        onCheckedChange={turn}
      />
    </Setting>
  )
}

// MARK: Choice

interface ChoiceProps<T> {
  label: string
  value: T
  options: readonly T[]
  onChange: (value: T) => void
  show: (option: T) => React.ReactNode
  /** The words for what is shown as an icon */
  describe?: (option: T) => string
}

/** One of a few options, all of them in sight */
function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
  show,
  describe,
}: ChoiceProps<T>) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      spacing={0}
      aria-label={label}
      value={String(value)}
      onValueChange={(picked) => {
        const option = options.find((option) => String(option) === picked)
        if (option !== undefined) onChange(option)
      }}
    >
      {options.map((option) => (
        <ToggleGroupItem
          key={option}
          value={String(option)}
          aria-label={describe?.(option)}
          title={describe?.(option)}
        >
          {show(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  )
}
