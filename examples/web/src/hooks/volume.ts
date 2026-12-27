import { useEffect, useSyncExternalStore } from "react"

import { changeSettings, onSettingsChange, settings } from "@/settings"

/** An iPhone leaves it to its own buttons */
export const canChangeVolume = (() => {
  const audio = new Audio()
  audio.volume = 0.5
  return audio.volume === 0.5
})()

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
