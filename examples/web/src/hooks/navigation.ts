import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react"
import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"
import { useParams, useSearchParams } from "react-router"

import type { ChannelContent } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

export function useSelectedChannelUrl(): AutomergeUrl {
  const { channel } = useParams()
  return channel as AutomergeUrl
}

// MARK: Panes next to the chat

const VIEWS = [
  "channel",
  "edit",
  "add",
  "invites",
  "new-invite",
  "add-by-code",
  "add-from-contacts",
] as const
const VIEWS_OF_ONE = ["member", "invite"] as const

/** What the pane of a channel shows */
export type ChannelPaneView =
  | { name: (typeof VIEWS)[number] }
  | { name: (typeof VIEWS_OF_ONE)[number]; id: string }

function parseView(param: string): ChannelPaneView {
  const [name, id] = param.split(":")
  const ofOne = VIEWS_OF_ONE.find((view) => view === name)
  if (ofOne && id) return { name: ofOne, id }
  return { name: VIEWS.find((view) => view === name) ?? "channel" }
}

/**
 * Kept in the URL, so going back and reloading work. With room next to the
 * chat the pane also stays open from channel to channel until it is closed.
 */
export function useChannelPane() {
  const [params, setParams] = useSearchParams()
  const staysOpen = useSyncExternalStore(
    onSettingsChange,
    () => settings.isChannelPaneOpen
  )
  const param = params.get("channel")

  let view: ChannelPaneView | undefined
  if (param) view = parseView(param)

  const open = (view: ChannelPaneView) => {
    changeSettings({ isChannelPaneOpen: true })
    setParams((params) => {
      params.delete("notes")
      params.set(
        "channel",
        "id" in view ? `${view.name}:${view.id}` : view.name
      )
      return params
    })
  }
  const close = () => {
    changeSettings({ isChannelPaneOpen: false })
    if (!param) return
    setParams((params) => {
      params.delete("channel")
      return params
    })
  }
  return { view, staysOpen, open, close }
}

/** What is open next to the chat */
export type NotesView = "list" | "deleted" | AutomergeUrl

/** Kept in the URL, so going back and reloading work */
export function useNotesView() {
  const [params, setParams] = useSearchParams()
  const param = params.get("notes")

  let view: NotesView | undefined
  if (param === "deleted") view = param
  else if (param) view = isValidAutomergeUrl(param) ? param : "list"

  const open = (view: NotesView) =>
    setParams((params) => {
      params.delete("channel")
      params.set("notes", view)
      return params
    })
  const close = () =>
    setParams((params) => {
      params.delete("notes")
      return params
    })
  return { view, open, close }
}

/** A board takes the place of the chat, its columns need the room */
export function isBoardView(
  view: NotesView | undefined,
  notes: ChannelContent["notes"]
): boolean {
  if (!view || view === "list" || view === "deleted") return false
  const info = notes[view]
  return info?.kind === "board" && !info.removed
}

// `@3xl` in the container queries
const WIDTH_REM = 48

/** Whether the element that gets `ref` has room for a pane next to the chat */
export function useHasRoom<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [hasRoom, setHasRoom] = useState(false)

  useLayoutEffect(() => {
    const el = ref.current!
    const measure = () => {
      const rem = parseFloat(
        getComputedStyle(document.documentElement).fontSize
      )
      setHasRoom(el.clientWidth >= WIDTH_REM * rem)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  return { ref, hasRoom }
}

// MARK: Settings and the tour

const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export type SettingsTab =
  "profile" | "privacy" | "devices" | "general" | "advanced"

// The tab stays while the dialog fades out
let settingsDialog = { isOpen: false, tab: "profile" as SettingsTab }

export function openSettings(tab: SettingsTab) {
  settingsDialog = { isOpen: true, tab }
  emit()
}

export function closeSettings() {
  if (!settingsDialog.isOpen) return
  settingsDialog = { ...settingsDialog, isOpen: false }
  emit()
}

export function useSettingsDialog() {
  return useSyncExternalStore(subscribe, () => settingsDialog)
}

const TOUR_DONE_KEY = "zerno-web.tour-done"

/** The first visit goes through the basics, later someone picks a topic */
export type TourStart = "basics" | "topics"

let tour: TourStart | undefined
if (localStorage.getItem(TOUR_DONE_KEY) === null) tour = "basics"

function changeTour(next: TourStart | undefined) {
  tour = next
  closeSettings()
  emit()
}

export function startTour() {
  changeTour("topics")
}

export function stopTour() {
  localStorage.setItem(TOUR_DONE_KEY, "1")
  changeTour(undefined)
}

/** `undefined` while the tour is not running */
export function useTour(): TourStart | undefined {
  return useSyncExternalStore(subscribe, () => tour)
}
