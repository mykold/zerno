/** What the desktop app adds to its window, see `examples/desktop` */
interface Tauri {
  core: {
    invoke<T>(command: string, args?: Record<string, unknown>): Promise<T>
  }
}

const tauri = (window as { __TAURI__?: Tauri }).__TAURI__

export const isDesktopApp = tauri !== undefined

export interface DesktopNotification {
  title: string
  body: string
  /** What a click opens */
  path?: string
}

/** The commands of the desktop app, only while `isDesktopApp` */
export const desktop = {
  async notify(notification: DesktopNotification): Promise<void> {
    await tauri!.core.invoke("notify", { ...notification })
  },
  /** Puts a dot on its icons until the window is in focus */
  async markUnread(): Promise<void> {
    await tauri!.core.invoke("mark_unread")
  },
  async startsWithSystem(): Promise<boolean> {
    return await tauri!.core.invoke<boolean>("autostart")
  },
  async setStartsWithSystem(on: boolean): Promise<void> {
    await tauri!.core.invoke("set_autostart", { on })
  },
  onOpen(open: (path: string) => void): () => void {
    const listener = (e: Event) => open((e as CustomEvent<string>).detail)
    window.addEventListener("zerno:open", listener)
    return () => window.removeEventListener("zerno:open", listener)
  },
}
