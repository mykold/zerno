import { useSyncExternalStore } from "react"

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<{ outcome: "accepted" | "dismissed" }>
}

export type Install =
  | { kind: "prompt"; install: () => Promise<void> }
  // Safari on iOS and iPadOS: Share, then Add to Home Screen
  | { kind: "share" }
  // Firefox on Android: the browser menu, then Install
  | { kind: "menu" }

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

function isInstalled() {
  if (matchMedia("(display-mode: standalone)").matches) return true
  return (navigator as { standalone?: boolean }).standalone === true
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
