// `Mod` is Cmd on a Mac and Ctrl elsewhere
const IS_MAC = /Mac|iPhone|iPad/.test(navigator.userAgent)

export interface Shortcut {
  /** With `+` between them, the last one as in `KeyboardEvent.code` */
  keys: string
  label: string
}

export const SHORTCUTS = {
  search: { keys: "Mod+KeyK", label: "Search everywhere" },
  searchChannel: { keys: "Mod+KeyF", label: "Search in the channel" },
  previousChannel: { keys: "Alt+ArrowUp", label: "Previous channel" },
  nextChannel: { keys: "Alt+ArrowDown", label: "Next channel" },
  previousUnread: {
    keys: "Alt+Shift+ArrowUp",
    label: "Previous unread channel",
  },
  nextUnread: { keys: "Alt+Shift+ArrowDown", label: "Next unread channel" },
  toNewest: { keys: "Escape", label: "Go to the newest message" },
  help: { keys: "Mod+Slash", label: "Keyboard shortcuts" },
} satisfies Record<string, Shortcut>

export type ShortcutName = keyof typeof SHORTCUTS

/** By the place of the key, so it works in every layout */
export function isPressed(e: KeyboardEvent, { keys }: Shortcut): boolean {
  const parts = keys.split("+")
  const isMod = parts.includes("Mod")
  return (
    e.code === parts.at(-1) &&
    e.metaKey === (isMod && IS_MAC) &&
    e.ctrlKey === (isMod && !IS_MAC) &&
    e.altKey === parts.includes("Alt") &&
    e.shiftKey === parts.includes("Shift")
  )
}

const KEY_NAMES: Record<string, string> = {
  Mod: IS_MAC ? "⌘" : "Ctrl",
  Alt: IS_MAC ? "⌥" : "Alt",
  Shift: IS_MAC ? "⇧" : "Shift",
  ArrowUp: "↑",
  ArrowDown: "↓",
  Escape: "Esc",
  Slash: "/",
}

export function keyNames({ keys }: Shortcut): string[] {
  return keys.split("+").map((key) => KEY_NAMES[key] ?? key.replace(/^Key/, ""))
}
