import { useCallback, useState, useSyncExternalStore } from "react"
import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"
import { useNavigate, useParams, useSearchParams } from "react-router"

import { channelPath } from "@/lib/channel-link"
import type { ChannelContent } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

export function useSelectedChannelUrl(): AutomergeUrl {
  const { channelUrl } = useParams()
  return channelUrl as AutomergeUrl
}

/** Goes to a message of the open channel, what is next to the chat stays */
export function useOpenMessage() {
  const channelUrl = useSelectedChannelUrl()
  const navigate = useNavigate()
  return useCallback(
    (messageId: string) => {
      const pathname = channelPath({ channelUrl, messageId })
      navigate({ pathname, search: location.search })
    },
    [channelUrl, navigate]
  )
}

/** The message that the address leads to, until the chat is there */
export function useLinkedMessage(): [string | undefined, () => void] {
  const channelUrl = useSelectedChannelUrl()
  const { messageId } = useParams()
  const navigate = useNavigate()
  const forget = useCallback(() => {
    const pathname = channelPath({ channelUrl })
    navigate({ pathname, search: location.search }, { replace: true })
  }, [channelUrl, navigate])
  return [messageId, forget]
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
  const [el, ref] = useState<T | null>(null)
  const subscribe = useCallback(
    (onChange: () => void) => {
      const observer = new ResizeObserver(onChange)
      if (el) observer.observe(el)
      return () => observer.disconnect()
    },
    [el]
  )
  const hasRoom = useSyncExternalStore(subscribe, () => {
    if (!el) return false
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize)
    return el.clientWidth >= WIDTH_REM * rem
  })

  return { ref, hasRoom }
}

// MARK: Settings, the search and the tour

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

let isHelpOpen = false

export function showShortcuts(isOpen: boolean) {
  isHelpOpen = isOpen
  if (isOpen) closeSettings()
  emit()
}

export function useShortcutsDialog(): boolean {
  return useSyncExternalStore(subscribe, () => isHelpOpen)
}

let isSearchOpen = false

function showSearch(isOpen: boolean) {
  isSearchOpen = isOpen
  emit()
}

export function openSearch() {
  showSearch(true)
}

export function closeSearch() {
  showSearch(false)
}

export function useSearchDialog(): boolean {
  return useSyncExternalStore(subscribe, () => isSearchOpen)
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
