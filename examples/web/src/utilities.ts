import { fromHex } from "zerno-core"

// MARK: formatTimestamp

const formats = {
  time: new Intl.DateTimeFormat("en", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
  weekday: new Intl.DateTimeFormat("en", { weekday: "long" }),
  day: new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
  }),
  dayYear: new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }),
  dateTime: new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }),
}

function dayDiff(timestamp: number): number {
  const startOfDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  return Math.round(
    (startOfDay(new Date()) - startOfDay(new Date(timestamp))) / 86_400_000
  )
}

export function formatDay(timestamp: number): string {
  const days = dayDiff(timestamp)
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return formats.weekday.format(timestamp)
  if (new Date(timestamp).getFullYear() === new Date().getFullYear())
    return formats.day.format(timestamp)
  return formats.dayYear.format(timestamp)
}

/** `seen` is the start of an hour, so nothing here is more exact */
export function formatSeen(seen: number): string {
  const hours = Math.floor((Date.now() - seen) / 3_600_000)
  if (hours < 1) return "Last seen within the hour"
  if (hours === 1) return "Last seen an hour ago"
  if (hours < 24) return `Last seen ${hours} hours ago`
  const day = formatDay(seen)
  if (day === "Yesterday") return "Last seen yesterday"
  return `Last seen on ${day}`
}

export function formatAgo(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  if (dayDiff(timestamp) <= 0) return `${Math.floor(minutes / 60)} h ago`
  return formatDay(timestamp)
}

/** For a line of text: "today", "5 days ago", after a month the date */
export function formatDaysAgo(timestamp: number): string {
  const days = dayDiff(timestamp)
  if (days <= 0) return "today"
  if (days === 1) return "yesterday"
  if (days < 30) return `${days} days ago`
  if (new Date(timestamp).getFullYear() === new Date().getFullYear())
    return formats.day.format(timestamp)
  return formats.dayYear.format(timestamp)
}

export function formatDate(timestamp: number): string {
  return formats.dayYear.format(timestamp)
}

export function formatDateTime(timestamp: number): string {
  return formats.dateTime.format(timestamp)
}

export function formatTimestamp(timestamp: number): {
  date?: string
  time: string
} {
  if (dayDiff(timestamp) <= 0) return { time: formats.time.format(timestamp) }
  return { date: formatDay(timestamp), time: formats.time.format(timestamp) }
}

// MARK: formatSize

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${Number((bytes / 1024 / 1024).toFixed(1))} MB`
}

// MARK: shortId

export function shortId(identifier: string, head = 8, tail = 6): string {
  const graphemes = [
    ...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(
      identifier
    ),
  ].map(({ segment }) => segment)
  if (graphemes.length <= head + tail) return identifier
  return (
    graphemes.slice(0, head).join("") + "..." + graphemes.slice(-tail).join("")
  )
}

// MARK: accountColor

export function accountColor(identifier: string, dimColor = false): string {
  const bytes = fromHex(identifier)

  let hash = 2166136261

  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 16777619)
  }

  const hue = (hash >>> 0) % 360

  return hslToHex(hue, 45, dimColor ? 45 : 62)
}

function hslToHex(h: number, s: number, l: number): string {
  s /= 100
  l /= 100

  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2

  let rgb: [number, number, number]

  if (h < 60) rgb = [c, x, 0]
  else if (h < 120) rgb = [x, c, 0]
  else if (h < 180) rgb = [0, c, x]
  else if (h < 240) rgb = [0, x, c]
  else if (h < 300) rgb = [x, 0, c]
  else rgb = [c, 0, x]

  return `#${rgb
    .map((v) =>
      Math.round((v + m) * 255)
        .toString(16)
        .padStart(2, "0")
    )
    .join("")}`
}
