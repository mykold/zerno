import type { KeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"

import { isDesktopApp } from "./lib/desktop.ts"
import { detectDevice } from "./lib/device.ts"
import { RELAY } from "./relay.ts"

const SETTINGS_KEY = "zerno-web.settings"

/** The choices in the settings, in MB */
export const LOAD_LIMITS = [1, 5, 10] as const
export type LoadLimit = (typeof LOAD_LIMITS)[number]

/** `forYou` is what calls you: mentions, answers, and channels of two */
export const NOTIFY_ABOUT = ["all", "forYou", "nothing"] as const
export type NotifyAbout = (typeof NOTIFY_ABOUT)[number]

/** What comes first in a date. The week starts on Monday or on Sunday with it */
export const DATE_ORDERS = ["day", "month"] as const
export type DateOrder = (typeof DATE_ORDERS)[number]

export const CLOCKS = [24, 12] as const
export type Clock = (typeof CLOCKS)[number]

/** Large files of others, to who asks for one that the server does not have */
export const GIVE_FILES = ["always", "ask", "never"] as const
export type GiveFiles = (typeof GIVE_FILES)[number]

/** How much large files can take on this device, in GB, 0 for no limit */
export const LARGE_FILES_LIMITS = [1, 5, 20, 100, 0] as const
export type LargeFilesLimit = (typeof LARGE_FILES_LIMITS)[number]

export const VOICE_SPEEDS = [1, 1.5, 2] as const
export type VoiceSpeed = (typeof VOICE_SPEEDS)[number]

export type NotesSort = "edited" | "created" | "title"

export interface Relay {
  key: string /* base64 verifying key */
  endpoints: string[]
}

export interface Settings {
  relay: Relay
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
  /** How a message is told about: with a sound, and by the system */
  sound: boolean
  notifications: boolean
  /** What was written, or only by whom */
  showsText: boolean
  notifyAbout: Exclude<NotifyAbout, "nothing">
  /** Nothing at all for now, whatever the others say */
  isMuted: boolean
  /** Channels that differ from `notifyAbout` */
  channelNotifyAbout: Record<string /* channel */, NotifyAbout>
  /** Percent of the browser's font size; every size in the app follows it */
  scale: number
  /** The theme is the one that all your devices share */
  sharesTheme: boolean
  dateOrder: DateOrder
  clock: Clock
  /** Larger files wait for a tap */
  loadLimit: LoadLimit
  giveFiles: GiveFiles
  /** Loads all large files by itself, for others and for later */
  keepsFiles: boolean
  largeFilesLimit: LargeFilesLimit
  /** Removes what was not opened for long and can be loaded again */
  savesSpace: boolean
  /** Your devices see the network address of each other */
  sendsDirectly: boolean
  /** What you answered about the stores of channels */
  fileStores: Record<string /* URL */, boolean>
  voiceSpeed: VoiceSpeed
  /** Your voice messages get their text after they are sent */
  voiceText: boolean
  /** The one you chose last for what you recorded, a code or empty */
  spokenLanguage: string
  /** Percent, of everything that the app plays itself */
  volume: number
  /** In pixels, when the notes are next to the chat */
  notesWidth: number
  notesSort: NotesSort
  /** When to ask again to link a second device, ms */
  linkDeviceAfter: number
  isChannelPaneOpen: boolean
  channelPaneWidth: number
}

export const defaultSettings: Settings = {
  relay: RELAY,
  keyhiveLogs: "warn",
  repoLogs: "",
  sound: true,
  // A browser asks first
  notifications: isDesktopApp,
  showsText: true,
  notifyAbout: "forYou",
  isMuted: false,
  channelNotifyAbout: {},
  scale: 100,
  sharesTheme: true,
  dateOrder: "day",
  clock: 24,
  // A phone is often on mobile data
  loadLimit: detectDevice().kind === "phone" ? 1 : 10,
  giveFiles: detectDevice().kind === "phone" ? "ask" : "always",
  keepsFiles: false,
  largeFilesLimit: 0,
  savesSpace: true,
  sendsDirectly: false,
  fileStores: {},
  voiceSpeed: 1,
  voiceText: true,
  spokenLanguage: "",
  volume: 100,
  notesWidth: 480,
  notesSort: "edited",
  linkDeviceAfter: 0,
  isChannelPaneOpen: false,
  channelPaneWidth: 320,
}

let loaded = defaultSettings
let loadError: Error | undefined
try {
  loaded = loadSettings()
} catch (e) {
  loadError = new Error(`Saved settings are broken: ${(e as Error).message}`)
}

export let settings = loaded
export const settingsError = loadError

// Only values that differ from the defaults are stored, so a new default
// reaches everyone who has not changed that setting
function storeSettings(next: Settings) {
  const stored: Record<string, unknown> = {}
  for (const key of Object.keys(next) as (keyof Settings)[]) {
    const value = JSON.stringify(next[key])
    if (value === JSON.stringify(defaultSettings[key])) continue
    stored[key] = next[key]
  }

  localStorage.setItem(SETTINGS_KEY, JSON.stringify(stored))
  // automerge-repo logs through `debug`, which reads it from here
  localStorage.setItem("debug", next.repoLogs)
}

// Apply at once, the rest only when the app starts
const LIVE_SETTINGS: (keyof Settings)[] = [
  "sound",
  "notifications",
  "showsText",
  "notifyAbout",
  "isMuted",
  "channelNotifyAbout",
  "scale",
  "sharesTheme",
  "dateOrder",
  "clock",
  "loadLimit",
  "giveFiles",
  "keepsFiles",
  "largeFilesLimit",
  "savesSpace",
  "sendsDirectly",
  "fileStores",
  "voiceSpeed",
  "voiceText",
  "spokenLanguage",
  "volume",
  "notesWidth",
  "notesSort",
  "linkDeviceAfter",
  "isChannelPaneOpen",
  "channelPaneWidth",
]

function needsReload(changes: Partial<Settings>): boolean {
  for (const key of Object.keys(changes) as (keyof Settings)[]) {
    if (LIVE_SETTINGS.includes(key)) continue
    if (JSON.stringify(changes[key]) !== JSON.stringify(settings[key])) {
      return true
    }
  }
  return false
}

const listeners = new Set<() => void>()

/** Reloads the page only if the changes need it */
export function changeSettings(changes: Partial<Settings>) {
  const next = { ...settings, ...changes }
  storeSettings(next)
  if (needsReload(changes)) {
    location.reload()
    return
  }
  settings = next
  for (const listener of listeners) listener()
}

export function onSettingsChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function resetSettings() {
  localStorage.removeItem(SETTINGS_KEY)
  localStorage.removeItem("debug")
  location.reload()
}

function loadSettings(): Settings {
  const raw = localStorage.getItem(SETTINGS_KEY)
  if (!raw) return defaultSettings

  const stored = JSON.parse(raw)
  for (const [key, value] of Object.entries(stored)) {
    if (!(key in defaultSettings)) throw new Error(`unknown "${key}"`)

    const expected = typeof defaultSettings[key as keyof Settings]
    if (typeof value !== expected) {
      throw new Error(`"${key}" is not a ${expected}`)
    }
  }
  if (stored.relay) checkRelay(stored.relay)

  return { ...defaultSettings, ...stored }
}

function checkRelay(relay: Relay) {
  if (typeof relay.key !== "string") throw new Error("relay has no key")
  if (!Array.isArray(relay.endpoints)) {
    throw new Error("relay has no endpoints")
  }
  for (const url of relay.endpoints) {
    if (typeof url !== "string") throw new Error(`bad endpoint ${url}`)
  }
}
