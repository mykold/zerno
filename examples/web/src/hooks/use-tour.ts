import { useSyncExternalStore } from "react"

import { closeSettings } from "@/hooks/use-settings-dialog"

const TOUR_DONE_KEY = "zerno-web.tour-done"

/** The first visit goes through the basics, later someone picks a topic */
export type TourStart = "basics" | "topics"

let start: TourStart | undefined
if (localStorage.getItem(TOUR_DONE_KEY) === null) start = "basics"

const listeners = new Set<() => void>()

function change(next: TourStart | undefined) {
  start = next
  closeSettings()
  for (const listener of listeners) listener()
}

export function startTour() {
  change("topics")
}

export function stopTour() {
  localStorage.setItem(TOUR_DONE_KEY, "1")
  change(undefined)
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/** `undefined` while the tour is not running */
export function useTour(): TourStart | undefined {
  return useSyncExternalStore(subscribe, () => start)
}
