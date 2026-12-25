import { useEffect, useSyncExternalStore } from "react"
import { toast } from "sonner"

import { showAppToast } from "@/components/app-toast"
import { InstallSteps } from "@/components/install-item"
import { detectDevice, isInstalled } from "@/lib/device"

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>
}

export type Install =
  | { kind: "prompt"; install: () => Promise<void> }
  // Safari on iOS and iPadOS: Share, then Add to Home Screen
  | { kind: "share" }
  // Firefox on Android: the browser menu, then Install
  | { kind: "menu" }
  // The app from `examples/desktop`
  | { kind: "windows"; install: () => void }

const WINDOWS_APP = "/desktop/ZernoSetup.exe"

// Fired once, before anything renders, so it is caught on import
let deferred: BeforeInstallPromptEvent | undefined
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault()
  deferred = e as BeforeInstallPromptEvent
  emit()
})

window.addEventListener("appinstalled", () => {
  deferred = undefined
  emit()
})

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

// Browsers without an install prompt still install from their own menus
function manualKind(): "share" | "menu" | undefined {
  const ua = navigator.userAgent
  const isIos =
    /iPhone|iPad|iPod/.test(ua) ||
    (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (isIos) return "share"
  if (/Android/.test(ua) && /Firefox\//.test(ua)) return "menu"
}

/** How this browser installs the app, `undefined` once it is installed */
export function useInstall(): Install | undefined {
  const event = useSyncExternalStore(subscribe, () => deferred)

  if (isInstalled()) return undefined
  if (/Windows/.test(navigator.userAgent)) {
    return { kind: "windows", install: () => location.assign(WINDOWS_APP) }
  }
  if (event) {
    const install = async () => {
      // A prompt can be shown only once
      deferred = undefined
      emit()
      await event.prompt()
    }
    return { kind: "prompt", install }
  }

  const kind = manualKind()
  if (kind) return { kind }
}

// MARK: useInstallToast

const DISMISSED_KEY = "zerno-web.install-dismissed"

/** Offers to install the app once on a phone or tablet */
export function useInstallToast() {
  const install = useInstall()

  useEffect(() => {
    if (!install) return
    if (detectDevice().kind === "desktop") return
    if (localStorage.getItem(DISMISSED_KEY)) return

    const dismiss = () => localStorage.setItem(DISMISSED_KEY, "1")

    let action
    if (install.kind === "prompt") {
      action = {
        label: "Install",
        onClick: async () => {
          dismiss()
          toast.dismiss("install")
          await install.install()
        },
      }
    }

    showAppToast({
      id: "install",
      title: "Install zerno-web",
      description: <InstallSteps install={install} />,
      action,
      onClose: dismiss,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [install?.kind])
}
