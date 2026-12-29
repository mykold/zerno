import type { ZernoThemeColors } from "@/service"

export const THEME_EDITOR_ID = "theme-editor"

/** Text with less is hard to read (WCAG AA) */
export const MIN_CONTRAST = 4.5

/** The ready ones, in the colors that an own theme starts from */
export const LIGHT_COLORS: ZernoThemeColors = {
  background: "#ffffff",
  text: "#0a0a0a",
  buttons: "#171717",
}
export const DARK_COLORS: ZernoThemeColors = {
  background: "#141414",
  text: "#fafafa",
  buttons: "#e5e5e5",
}

function channels(color: string): number[] {
  return [1, 3, 5].map((start) => parseInt(color.slice(start, start + 2), 16))
}

function toHex(channels: number[]): string {
  let hex = "#"
  for (const channel of channels) {
    hex += Math.round(channel).toString(16).padStart(2, "0")
  }
  return hex
}

/** `part` of `to` in `from`, from 0 to 1 */
function mix(from: string, to: string, part: number): string {
  const end = channels(to)
  return toHex(channels(from).map((v, i) => v + (end[i] - v) * part))
}

function luminance(color: string): number {
  const [r, g, b] = channels(color).map((channel) => {
    const part = channel / 255
    if (part <= 0.04045) return part / 12.92
    return ((part + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** From 1 for the same color to 21 for black on white */
export function contrast(a: string, b: string): number {
  const [dark, light] = [luminance(a), luminance(b)].sort((a, b) => a - b)
  return (light + 0.05) / (dark + 0.05)
}

/** Black or white, what is easier to read on it */
function textOn(color: string): string {
  if (contrast(color, "#ffffff") > contrast(color, "#111111")) return "#ffffff"
  return "#111111"
}

export function isDarkTheme({ background }: ZernoThemeColors): boolean {
  return textOn(background) === "#ffffff"
}

/** With the colors that follow from the main ones */
export function allColors(
  colors: ZernoThemeColors
): Required<ZernoThemeColors> {
  const { background, text, buttons } = colors
  return {
    sidebar: mix(background, text, 0.035),
    ownMessages: mix(background, buttons, 0.22),
    messages: mix(background, text, 0.08),
    lines: mix(background, text, 0.14),
    mentions: isDarkTheme(colors) ? "#51a2ff" : "#155dfc",
    unread: "#fb2c36",
    ...colors,
  }
}

/** The variables of `index.css` that make the theme */
export function themeVariables(
  colors: ZernoThemeColors
): Record<string, string> {
  const all = allColors(colors)
  const { background, text, buttons } = all
  const raised = mix(background, text, 0.04)
  const muted = mix(background, text, 0.09)
  const onButtons = textOn(buttons)
  return {
    "--background": background,
    "--foreground": text,
    "--card": raised,
    "--card-foreground": text,
    "--popover": raised,
    "--popover-foreground": text,
    "--primary": buttons,
    "--primary-foreground": onButtons,
    "--secondary": muted,
    "--secondary-foreground": text,
    "--muted": muted,
    "--muted-foreground": mix(background, text, 0.65),
    "--accent": muted,
    "--accent-foreground": text,
    "--border": all.lines,
    "--input": mix(all.lines, text, 0.08),
    "--ring": mix(background, buttons, 0.6),
    "--bubble": all.messages,
    "--bubble-own": all.ownMessages,
    "--mention": all.mentions,
    "--mention-foreground": all.mentions,
    "--unread": all.unread,
    "--unread-foreground": textOn(all.unread),
    "--sidebar": all.sidebar,
    "--sidebar-foreground": text,
    "--sidebar-primary": buttons,
    "--sidebar-primary-foreground": onButtons,
    "--sidebar-accent": mix(all.sidebar, text, 0.09),
    "--sidebar-accent-foreground": text,
    "--sidebar-border": all.lines,
    "--sidebar-ring": mix(background, buttons, 0.6),
  }
}

/** Where the text is hard to read, if anywhere */
export function hardToRead(colors: ZernoThemeColors): string | undefined {
  const { text, background, sidebar, messages, ownMessages } = allColors(colors)
  const places = {
    "the background": background,
    "the channel list": sidebar,
    "my messages": ownMessages,
    "messages of others": messages,
  }
  for (const [place, color] of Object.entries(places)) {
    if (contrast(text, color) < MIN_CONTRAST) return place
  }
  return undefined
}

/** Hue in degrees, the others from 0 to 1 */
function fromHsl(hue: number, saturation: number, lightness: number): string {
  const amplitude = saturation * Math.min(lightness, 1 - lightness)
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12
    const wave = Math.max(-1, Math.min(k - 3, 9 - k, 1))
    return 255 * (lightness - amplitude * wave)
  }
  return toHex([channel(0), channel(8), channel(4)])
}

/** Always easy to read, as dark or as light as the one before */
export function randomColors(isDark: boolean): ZernoThemeColors {
  const hue = Math.random() * 360
  const buttonsHue = hue + 60 + Math.random() * 240
  if (isDark) {
    return {
      background: fromHsl(hue, 0.3, 0.09),
      text: fromHsl(hue, 0.2, 0.93),
      buttons: fromHsl(buttonsHue, 0.65, 0.68),
    }
  }
  return {
    background: fromHsl(hue, 0.4, 0.97),
    text: fromHsl(hue, 0.3, 0.1),
    buttons: fromHsl(buttonsHue, 0.65, 0.35),
  }
}
