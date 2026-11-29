import type {
  KeyhiveLogLevel,
  SyncServerIdentity,
} from "@automerge/automerge-repo-keyhive"

import { SYNC_SERVER } from "./sync-server.ts"

const SETTINGS_KEY = "zerno-web.settings"

export interface Settings {
  relayUrl: string // Empty works offline
  relay: SyncServerIdentity
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string // `debug` namespaces, e.g. "automerge-repo:*"
  sound: boolean
}

export const defaultSettings: Settings = {
  relayUrl: SYNC_SERVER.subductionWebsocketEndpoints[0],
  relay: SYNC_SERVER.syncServer,
  keyhiveLogs: "warn",
  repoLogs: "",
  sound: true,
}

// Changing settings reloads the page, so they are read once
export const settings: Settings = {
  ...defaultSettings,
  ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}"),
}

export function changeSettings(changes: Partial<Settings>) {
  const next = { ...settings, ...changes }
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next))
  // automerge-repo logs through `debug`, which reads it from here
  localStorage.setItem("debug", next.repoLogs)
  location.reload()
}
