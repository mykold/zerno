import type {
  KeyhiveLogLevel,
  SyncServerIdentity,
} from "@automerge/automerge-repo-keyhive"

import { SYNC_SERVER } from "./sync-server.ts"

const SETTINGS_KEY = "zerno-web.settings"

export interface Relay {
  syncServer: SyncServerIdentity
  subductionWebsocketEndpoints: string[]
}

export interface Settings {
  relay: Relay
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
  sound: boolean
}

export const defaultSettings: Settings = {
  relay: SYNC_SERVER,
  keyhiveLogs: "warn",
  repoLogs: "",
  sound: true,
}

let loaded = defaultSettings
let loadError: Error | undefined
try {
  loaded = loadSettings()
} catch (e) {
  loadError = new Error(`Saved settings are broken: ${(e as Error).message}`)
}

export const settings = loaded
export const settingsError = loadError

// Only values that differ from the defaults are stored, so a new default
// reaches everyone who has not changed that setting
export function changeSettings(changes: Partial<Settings>) {
  const next = { ...settings, ...changes }

  const stored: Record<string, unknown> = {}
  for (const key of Object.keys(next) as (keyof Settings)[]) {
    const value = JSON.stringify(next[key])
    if (value === JSON.stringify(defaultSettings[key])) continue
    stored[key] = next[key]
  }

  localStorage.setItem(SETTINGS_KEY, JSON.stringify(stored))
  // automerge-repo logs through `debug`, which reads it from here
  localStorage.setItem("debug", next.repoLogs)
  location.reload()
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
  if (typeof relay.syncServer?.peerId !== "string") {
    throw new Error("relay has no syncServer.peerId")
  }
  if (typeof relay.syncServer.contactCardJson !== "string") {
    throw new Error("relay has no syncServer.contactCardJson")
  }
  if (!Array.isArray(relay.subductionWebsocketEndpoints)) {
    throw new Error("relay has no subductionWebsocketEndpoints")
  }
  for (const url of relay.subductionWebsocketEndpoints) {
    if (typeof url !== "string") throw new Error(`bad endpoint ${url}`)
  }
}
