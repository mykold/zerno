import { useEffect, useState, useSyncExternalStore } from "react"
import { MonitorIcon, MoonIcon, SunIcon } from "lucide-react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { BuildVersion } from "@/components/build-version"
import { InstallItem } from "@/components/install-item"
import { Choice } from "@/components/settings/choice"
import { VolumeButton } from "@/components/volume-button"
import { NotifyChoice } from "@/components/settings/notify-choice"
import { NOTIFY_ABOUT_TEXT } from "@/lib/notify-about"
import { DownloadItem } from "@/components/settings/download-item"
import { Setting } from "@/components/settings/setting"
import { VoiceTextSettings } from "@/components/settings/voice-text-settings"
import { useTheme } from "@/components/theme-provider"
import { canMakeText } from "@/lib/speech/speech"
import { useIsTouch } from "@/hooks/browser"
import { useInstall } from "@/hooks/install"
import {
  askToNotify,
  canNotify,
  notifyPermission,
  useCanPush,
} from "@/hooks/notifications"
import { showShortcuts, startTour } from "@/hooks/navigation"
import { desktop, isDesktopApp } from "@/lib/desktop"
import { detectDevice, systemOf } from "@/lib/device"
import {
  changeSettings,
  CLOCKS,
  DATE_ORDERS,
  LOAD_LIMITS,
  onSettingsChange,
  settings,
  type LoadLimit,
  type NotifyAbout,
} from "@/settings"
import { formatDateIn, formatTimeIn } from "@/utilities"

const THEMES = ["light", "dark", "system"] as const
const THEME_ICONS = {
  light: <SunIcon />,
  dark: <MoonIcon />,
  system: <MonitorIcon />,
}
const SCALES = [80, 90, 100, 110, 120]
// A day that cannot be taken for a month, and an evening
const EXAMPLE_DATE = new Date(2027, 0, 28, 19, 30).getTime()

export function GeneralTab() {
  const { scale, loadLimit, dateOrder, clock } = useSyncExternalStore(
    onSettingsChange,
    () => settings
  )
  const { theme, setTheme } = useTheme()
  const install = useInstall()
  const isComputer = detectDevice().kind === "desktop"
  const isMac = systemOf(navigator.userAgent) === "macOS"
  const isTouch = useIsTouch()

  return (
    <div className="grid gap-1">
      {isComputer && !isDesktopApp && <DownloadItem />}
      {/* On a computer the app above does more, only a Mac has none yet */}
      {(!isComputer || isMac) && install && (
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

      <Setting
        title="Date"
        about={`The week starts on ${dateOrder === "day" ? "Monday" : "Sunday"}`}
        wraps
      >
        <Choice
          label="Date"
          value={dateOrder}
          options={DATE_ORDERS}
          onChange={(dateOrder) => changeSettings({ dateOrder })}
          show={(order) => formatDateIn(order, EXAMPLE_DATE)}
        />
      </Setting>

      <Setting title="Time" wraps>
        <Choice
          label="Time"
          value={clock}
          options={CLOCKS}
          onChange={(clock) => changeSettings({ clock })}
          show={(clock) => formatTimeIn(clock, EXAMPLE_DATE)}
        />
      </Setting>

      <NotificationSettings />
      {canMakeText && <VoiceTextSettings />}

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

      {!isTouch && (
        <Setting title="Keyboard shortcuts">
          <Button
            variant="outline"
            size="sm"
            onClick={() => showShortcuts(true)}
          >
            Show shortcuts
          </Button>
        </Setting>
      )}

      <Setting title="Tour" about="Shows where things are">
        <Button variant="outline" size="sm" onClick={startTour}>
          Show tour
        </Button>
      </Setting>

      <BuildVersion className="mt-3" />
    </div>
  )
}

// MARK: NotificationSettings

/** What to tell about first, then how */
function NotificationSettings() {
  const { sound, notifications, showsText, isMuted, notifyAbout } =
    useSyncExternalStore(onSettingsChange, () => settings)
  const canPush = useCanPush()
  const isBlocked = canNotify && notifyPermission() === "denied"
  const about = isMuted ? "nothing" : notifyAbout

  const changeAbout = (about: NotifyAbout) => {
    if (about === "nothing") changeSettings({ isMuted: true })
    else changeSettings({ isMuted: false, notifyAbout: about })
  }
  const turnNotifications = async (on: boolean) => {
    if (on) on = (await askToNotify()) === "granted"
    changeSettings({ notifications: on })
  }

  return (
    <section
      aria-label="Notifications"
      data-tour="notifications"
      className="my-2 border-y py-2"
    >
      <Setting
        title="Notify me about"
        about={`${NOTIFY_ABOUT_TEXT[about].about}. A channel can have its own choice, see its details`}
        wraps
      >
        <NotifyChoice value={about} onChange={changeAbout} />
      </Setting>
      <fieldset disabled={isMuted} className="disabled:opacity-50">
        {canNotify && (
          <Setting
            title="Show on the screen"
            about={
              isBlocked
                ? "Blocked in the browser settings"
                : canPush
                  ? "Also when Zerno is closed"
                  : "While Zerno is in the background"
            }
            htmlFor="settings-notifications"
          >
            <Switch
              id="settings-notifications"
              checked={notifications && !isBlocked}
              disabled={isBlocked}
              onCheckedChange={turnNotifications}
            />
          </Setting>
        )}
        {canNotify && notifications && !isBlocked && (
          <Setting
            title="Show the message text"
            about="Off: only who wrote"
            htmlFor="settings-shows-text"
          >
            <Switch
              id="settings-shows-text"
              checked={showsText}
              onCheckedChange={(showsText) => changeSettings({ showsText })}
            />
          </Setting>
        )}
        <Setting
          title="Play a sound"
          about="While Zerno is in the background"
          htmlFor="settings-sound"
        >
          <VolumeButton />
          <Switch
            id="settings-sound"
            checked={sound}
            onCheckedChange={(sound) => changeSettings({ sound })}
          />
        </Setting>
      </fieldset>
    </section>
  )
}

// MARK: AutostartSetting

function AutostartSetting() {
  const [isOn, setIsOn] = useState<boolean>()

  useEffect(() => {
    desktop.opensAtLogin().then(setIsOn, console.error)
    return desktop.on("autostart", setIsOn)
  }, [])

  const turn = async (on: boolean) => {
    try {
      await desktop.setOpensAtLogin(on)
      setIsOn(on)
    } catch (e) {
      toast.error("Could not change it", { description: String(e) })
    }
  }

  return (
    <Setting
      title="Open at login"
      about="Without the window, only its icon in the tray"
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
