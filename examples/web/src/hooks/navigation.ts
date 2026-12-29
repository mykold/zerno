import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { useLocation, useNavigate } from "react-router"

import {
  channelPath,
  parseChannelPath,
  type ChannelLink,
  type DetailsView,
  type NotesView,
} from "@/lib/channel-link"
import { useIsMobile } from "@/hooks/use-mobile"
import type { ChannelContent, ZernoTheme, ZernoThemeDraft } from "@/service"
import { changeSettings, onSettingsChange, settings } from "@/settings"

/** What the address shows, `undefined` outside of a channel */
export function useChannelLink(): ChannelLink | undefined {
  const { pathname } = useLocation()
  return useMemo(() => parseChannelPath(pathname), [pathname])
}

export function useSelectedChannelUrl(): AutomergeUrl | undefined {
  return useChannelLink()?.channelUrl
}

/** The recent channels and people. On a computer `/` shows them too */
export const HOME_PATH = "/home"

/** On phones the channel list is the screen until something is picked */
export function useIsChannelList(): boolean {
  const isMobile = useIsMobile()
  const { pathname } = useLocation()
  const selectedChannelUrl = useSelectedChannelUrl()
  return isMobile && !selectedChannelUrl && pathname !== HOME_PATH
}

/** Goes to a message of the open channel, what is next to the chat stays */
export function useOpenMessage() {
  const navigate = useNavigate()
  return useCallback(
    (messageId: string) =>
      navigate(location.pathname, { state: { messageId } }),
    [navigate]
  )
}

/** The message to go to, until the chat is there */
export function useLinkedMessage(): [string | undefined, () => void] {
  const { pathname, state } = useLocation()
  const navigate = useNavigate()
  const link = parseChannelPath(pathname)

  const forget = useCallback(() => {
    const { messageId, ...rest } = parseChannelPath(location.pathname)!
    navigate(messageId ? channelPath(rest) : location.pathname, {
      replace: true,
    })
  }, [navigate])
  return [link?.messageId ?? state?.messageId, forget]
}

// MARK: Panes next to the chat

// `@3xl` in the container queries
const WIDTH_REM = 48

/** Whether a pane fits next to the chat, or covers it */
export const HasRoomContext = createContext(false)

/** For the element that gets `ref` */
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

/**
 * The details of a channel. With room next to the chat the pane stays open from
 * channel to channel until it is closed
 */
export function useDetails(channelUrl: AutomergeUrl) {
  const link = useChannelLink()
  const navigate = useNavigate()
  const hasRoom = useContext(HasRoomContext)
  const staysOpen = useSyncExternalStore(
    onSettingsChange,
    () => settings.isChannelPaneOpen
  )

  let view: DetailsView | undefined
  if (link?.channelUrl === channelUrl) {
    view = link.details
    if (!view && !link.notes && hasRoom && staysOpen) view = { name: "channel" }
  }

  const open = (details: DetailsView) => {
    changeSettings({ isChannelPaneOpen: true })
    navigate(channelPath({ channelUrl, details }))
  }
  const close = () => {
    changeSettings({ isChannelPaneOpen: false })
    if (link?.details) navigate(channelPath({ channelUrl }))
  }
  const toggle = () => {
    if (view) close()
    else open({ name: "channel" })
  }
  return { view, open, close, toggle }
}

/** The notes of the open channel */
export function useNotesView() {
  const link = useChannelLink()
  const navigate = useNavigate()

  const show = (notes: NotesView | undefined) => {
    navigate(channelPath({ channelUrl: link!.channelUrl, notes }))
  }
  return { view: link?.notes, open: show, close: () => show(undefined) }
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
  | "profile"
  | "privacy"
  | "devices"
  | "storage"
  | "general"
  | "appearance"
  | "advanced"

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

export interface ThemeEditing {
  id: string
  theme: ZernoTheme
  /** What was changed before, when it opens again */
  draft?: ZernoThemeDraft
}

let themeEditing: ThemeEditing | undefined

/** Next to the app, which shows the theme at once */
export function openThemeEditor(editing: ThemeEditing) {
  themeEditing = editing
  closeSettings()
  emit()
}

export function closeThemeEditor() {
  themeEditing = undefined
  emit()
}

export function useThemeEditing(): ThemeEditing | undefined {
  return useSyncExternalStore(subscribe, () => themeEditing)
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
