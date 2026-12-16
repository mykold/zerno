import { useSyncExternalStore } from "react"

export type SettingsTab =
  "profile" | "privacy" | "devices" | "general" | "advanced"

// The tab stays while the dialog fades out
let state = { isOpen: false, tab: "profile" as SettingsTab }
const listeners = new Set<() => void>()

function change(next: typeof state) {
  state = next
  for (const listener of listeners) listener()
}

export function openSettings(tab: SettingsTab) {
  change({ isOpen: true, tab })
}

export function closeSettings() {
  if (state.isOpen) change({ ...state, isOpen: false })
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useSettingsDialog() {
  return useSyncExternalStore(subscribe, () => state)
}
