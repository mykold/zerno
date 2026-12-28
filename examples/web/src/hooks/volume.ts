import { useEffect, useSyncExternalStore } from "react"

import { changeSettings, onSettingsChange, settings } from "@/settings"

/** Of `audio` and `video`. An iPhone leaves it to its own buttons */
export let canChangeVolume = false

// An iPhone takes the new volume, and a moment later it is back at the old one
const probe = new Audio()
probe.volume = 0.5
setTimeout(() => {
  canChangeVolume = probe.volume === 0.5
})

let lastVolume = settings.volume || 100

/** One for everything that the app plays, in percent */
export function useVolume() {
  const volume = useSyncExternalStore(onSettingsChange, () => settings.volume)

  const change = (next: number) => {
    if (next > 0) lastVolume = next
    changeSettings({ volume: next })
  }

  const toggleMute = () => change(volume > 0 ? 0 : lastVolume)

  return { volume, change, toggleMute }
}

/** `ref` is of an `audio` or `video` element */
export function useVolumeOf(ref: React.RefObject<HTMLMediaElement | null>) {
  const { volume } = useVolume()
  useEffect(() => {
    ref.current!.volume = volume / 100
  }, [ref, volume])
}
