import { LOOK_LIMITS } from "@/lib/theme"
import type { ZernoTheme, ZernoThemeColors, ZernoThemeLook } from "@/service"

// All of the theme is in the link, after "#", so it never reaches the server
const MARK = "#theme="
const MAX_NAME_LENGTH = 40
const MAX_FONT_LENGTH = 100

const MAIN = ["background", "text", "buttons"] as const
const PARTS = [
  "sidebar",
  "ownMessages",
  "messages",
  "lines",
  "mentions",
  "unread",
] as const
const FONTS = ["font", "codeFont"] as const
const NUMBERS = ["corners", "spacing", "textSize"] as const

/** What does not fit into a link */
export function leftOutOfLink({ look }: ZernoTheme): string | undefined {
  const hasPhoto = look?.fill?.kind === "photo"
  if (hasPhoto && look.fontFile) return "photo and font file"
  if (hasPhoto) return "photo"
  if (look?.fontFile) return "font file"
  return undefined
}

export function themeLink({ name, colors, look = {} }: ZernoTheme): string {
  // The name and the fonts come first: a dot at the end of a link in a text
  // would not belong to it
  const about = new URLSearchParams({ theme: name })
  for (const key of FONTS) {
    const font = look[key]
    if (font && !(key === "font" && look.fontFile)) about.set(key, font)
  }
  for (const key of [...MAIN, ...PARTS]) {
    const color = colors[key]
    if (color) about.set(key, color.slice(1))
  }
  for (const key of NUMBERS) {
    if (look[key] !== undefined) about.set(key, String(look[key]))
  }
  if (look.isFlat) about.set("flat", "1")
  if (look.fill?.kind === "gradient") {
    about.set("gradient", look.fill.color.slice(1))
    about.set("angle", String(look.fill.angle))
  }
  return `${location.origin}/#${about}`
}

export function isThemeHash(hash: string): boolean {
  return hash.startsWith(MARK)
}

/** The theme of a link, or `undefined`; throws on a malformed one */
export function openedTheme(hash: string): ZernoTheme | undefined {
  if (!isThemeHash(hash)) return undefined
  const about = new URLSearchParams(hash.slice(1))

  const color = (key: string): string | undefined => {
    const value = about.get(key)
    if (value === null) return undefined
    if (!/^[0-9a-f]{6}$/i.test(value)) throw new Error(`Invalid ${key}`)
    return `#${value.toLowerCase()}`
  }
  const number = (key: string, { min, max }: { min: number; max: number }) => {
    const value = Number(about.get(key))
    if (!(value >= min && value <= max)) throw new Error(`Invalid ${key}`)
    return value
  }

  const [background, text, buttons] = MAIN.map(color)
  if (!background || !text || !buttons) throw new Error("Missing colors")
  const colors: ZernoThemeColors = { background, text, buttons }
  for (const key of PARTS) {
    const value = color(key)
    if (value) colors[key] = value
  }

  const look: ZernoThemeLook = {}
  for (const key of FONTS) {
    const font = about.get(key)
    if (font) look[key] = font.slice(0, MAX_FONT_LENGTH)
  }
  for (const key of NUMBERS) {
    if (about.has(key)) look[key] = number(key, LOOK_LIMITS[key])
  }
  if (about.has("flat")) look.isFlat = true
  const second = color("gradient")
  if (second) {
    const angle = number("angle", LOOK_LIMITS.angle)
    look.fill = { kind: "gradient", color: second, angle }
  }

  const name = about.get("theme")!.trim().slice(0, MAX_NAME_LENGTH)
  const theme: ZernoTheme = { name: name || "Theme", colors }
  if (Object.keys(look).length > 0) theme.look = look
  return theme
}
