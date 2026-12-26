import {
  AppWindowIcon,
  RotateCwIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UnplugIcon,
} from "lucide-react"

import { ErrorScreen } from "@/components/error-screen"
import { Button } from "@/components/ui/button"
import { changeSettings, defaultSettings, resetSettings } from "@/settings"

function ReloadButton({ variant }: { variant?: "outline" }) {
  return (
    <Button variant={variant} onClick={() => location.reload()}>
      <RotateCwIcon />
      Reload
    </Button>
  )
}

export function BrokenSettings({ error }: { error: Error }) {
  return (
    <ErrorScreen
      icon={<SettingsIcon />}
      title="Settings can't be read"
      description="Something changed them outside the app. Reset them to the defaults; your account and channels stay."
      actions={<Button onClick={resetSettings}>Reset settings</Button>}
      error={error}
    />
  )
}

export function OpenInOtherTab() {
  return (
    <ErrorScreen
      icon={<AppWindowIcon />}
      title="Zerno is open in another tab"
      description="It runs in one tab at a time. Keep using the other tab, or close it and this one opens by itself."
      actions={<ReloadButton variant="outline" />}
    />
  )
}

export function LinkOpenedInOtherTab() {
  return (
    <ErrorScreen
      icon={<AppWindowIcon />}
      title="The link is open in your other tab"
      description="Zerno runs in one tab at a time, so you can close this one."
      actions={<ReloadButton variant="outline" />}
    />
  )
}

export function CouldNotStart({ error }: { error: unknown }) {
  const resetRelay = () => {
    changeSettings({ relay: defaultSettings.relay })
    location.reload()
  }
  return (
    <ErrorScreen
      icon={<UnplugIcon />}
      title="Zerno could not start"
      description="Most often the relay in the settings is wrong. Resetting it keeps your account and channels."
      actions={
        <>
          <Button onClick={resetRelay}>Reset relay</Button>
          <ReloadButton variant="outline" />
        </>
      }
      error={error}
      canDeleteData
    />
  )
}

export function Crashed({ error }: { error: unknown }) {
  return (
    <ErrorScreen
      icon={<TriangleAlertIcon />}
      title="Something went wrong"
      description="The app hit an error it can't recover from. Reload it; everything you sent is kept."
      actions={<ReloadButton />}
      error={error}
      canDeleteData
    />
  )
}
