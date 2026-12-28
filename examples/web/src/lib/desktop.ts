/** What the desktop app adds to its window, see `examples/desktop` */
interface Tauri {
  core: {
    invoke<T>(command: string, args?: unknown): Promise<T>
  }
}

export interface DesktopBuild {
  commit: string
  date: number | null /* ms */
  /** `desktop.models` works, older builds do not have it */
  hasModels?: true
}

const { __TAURI__: tauri, __ZERNO__: build } = window as {
  __TAURI__?: Tauri
  __ZERNO__?: DesktopBuild
}

export const isDesktopApp = tauri !== undefined

export interface DesktopNotification {
  title: string
  body: string
  /** What a click opens */
  path?: string
}

/** What the app tells the page, see `tell` in `window.rs` */
export interface DesktopEvents {
  /** A click on a notification, with the path that it leads to */
  open: string
  /** "Settings" in the menu of the tray */
  settings: null
  /** "Mute notifications" in the menu of the tray */
  muted: boolean
  /** "Open at login" in the menu of the tray */
  autostart: boolean
}

/** A key with its value, `undefined` where there is none */
export type DesktopEntry = readonly [string, Uint8Array | undefined]

// MARK: Entries as bytes, the other side is `store.rs`

const NONE = 0xffffffff

function toBytes(entries: readonly DesktopEntry[]): Uint8Array {
  const encoder = new TextEncoder()
  const parts: [Uint8Array, Uint8Array | undefined][] = []
  let size = 0
  for (const [key, value] of entries) {
    const name = encoder.encode(key)
    parts.push([name, value])
    size += 8 + name.length + (value?.length ?? 0)
  }

  const bytes = new Uint8Array(size)
  const view = new DataView(bytes.buffer)
  let at = 0
  for (const [name, value] of parts) {
    view.setUint32(at, name.length, true)
    bytes.set(name, at + 4)
    at += 4 + name.length
    view.setUint32(at, value?.length ?? NONE, true)
    if (value) bytes.set(value, at + 4)
    at += 4 + (value?.length ?? 0)
  }
  return bytes
}

function toEntries(answer: ArrayBuffer): DesktopEntry[] {
  const decoder = new TextDecoder()
  const bytes = new Uint8Array(answer)
  const view = new DataView(bytes.buffer)
  const entries: DesktopEntry[] = []
  let at = 0
  while (at < bytes.length) {
    const nameEnd = at + 4 + view.getUint32(at, true)
    const name = decoder.decode(bytes.subarray(at + 4, nameEnd))
    const length = view.getUint32(nameEnd, true)
    at = nameEnd + 4
    if (length === NONE) {
      entries.push([name, undefined])
      continue
    }
    // Copied, so that one kept value does not keep all of them
    entries.push([name, bytes.slice(at, at + length)])
    at += length
  }
  return entries
}

// MARK: Commands

/** The commands of the desktop app, only while `isDesktopApp` */
export const desktop = {
  /** Missing in a browser, and in the first builds, which have no store */
  build,

  async notify(notification: DesktopNotification): Promise<void> {
    await tauri!.core.invoke("notify", { ...notification })
  },
  /** Puts a dot on its icons until the window is in focus */
  async markUnread(): Promise<void> {
    await tauri!.core.invoke("mark_unread")
  },
  async opensAtLogin(): Promise<boolean> {
    return await tauri!.core.invoke<boolean>("autostart")
  },
  async setOpensAtLogin(on: boolean): Promise<void> {
    await tauri!.core.invoke("set_autostart", { on })
  },
  /** Puts the check mark in the menu of the tray */
  async showMuted(isMuted: boolean): Promise<void> {
    await tauri!.core.invoke("show_muted", { isMuted })
  },
  on<Name extends keyof DesktopEvents>(
    name: Name,
    listener: (detail: DesktopEvents[Name]) => void
  ): () => void {
    const onEvent = (e: Event) => listener((e as CustomEvent).detail)
    window.addEventListener(`zerno:${name}`, onEvent)
    return () => window.removeEventListener(`zerno:${name}`, onEvent)
  },

  async list(prefix: string): Promise<string[]> {
    return await tauri!.core.invoke<string[]>("store_list", { prefix })
  },
  async load(keys: string[]): Promise<DesktopEntry[]> {
    return toEntries(await tauri!.core.invoke("store_load", { keys }))
  },
  async loadPrefix(prefix: string): Promise<DesktopEntry[]> {
    return toEntries(await tauri!.core.invoke("store_load_prefix", { prefix }))
  },
  /** Saves every entry or none, one without a value is removed */
  async save(entries: readonly DesktopEntry[]): Promise<void> {
    await tauri!.core.invoke("store_save", toBytes(entries))
  },
  /** Replaces an entry only if it still is what is expected */
  async swap(expected: DesktopEntry, next: DesktopEntry): Promise<boolean> {
    return await tauri!.core.invoke("store_swap", toBytes([expected, next]))
  },
  async removePrefix(prefix: string): Promise<void> {
    await tauri!.core.invoke("store_remove_prefix", { prefix })
  },

  /** Big files in a folder, a name is of `a-z`, digits and dashes */
  models: {
    async list(): Promise<[name: string, size: number][]> {
      return await tauri!.core.invoke("models_list")
    },
    async load(name: string): Promise<ArrayBuffer> {
      return await tauri!.core.invoke("models_load", { name })
    },
    async save(name: string, bytes: Uint8Array): Promise<void> {
      await tauri!.core.invoke("models_save", toBytes([[name, bytes]]))
    },
    async remove(name: string): Promise<void> {
      await tauri!.core.invoke("models_remove", { name })
    },
  },
}
