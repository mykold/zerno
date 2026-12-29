import { fromHex } from "zerno-core"

import { startOf, type ZernoWhen } from "@/service"
import {
  onSettingsChange,
  settings,
  type Clock,
  type DateOrder,
  type Settings,
} from "@/settings"

// MARK: formatTimestamp

const LOCALES: Record<DateOrder, string> = { day: "en-GB", month: "en-US" }

function createFormats({ dateOrder, clock }: Settings, timeZone?: string) {
  const locale = LOCALES[dateOrder]
  const isHalfDay = clock === 12
  return {
    // The same words in both orders: "7:30 PM", not "7:30 pm"
    time: new Intl.DateTimeFormat("en-US", {
      hour: isHalfDay ? "numeric" : "2-digit",
      minute: "2-digit",
      hourCycle: isHalfDay ? "h12" : "h23",
      timeZone,
    }),
    weekday: new Intl.DateTimeFormat(locale, { weekday: "long" }),
    weekdayShort: new Intl.DateTimeFormat(locale, { weekday: "short" }),
    weekdayDay: new Intl.DateTimeFormat(locale, {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone,
    }),
    day: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }),
    dayYear: new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric",
      year: "numeric",
    }),
  }
}

let formats = createFormats(settings)
onSettingsChange(() => (formats = createFormats(settings)))

/** The date as each order writes it, to choose one */
export function formatDateIn(dateOrder: DateOrder, timestamp: number): string {
  return createFormats({ ...settings, dateOrder }).dayYear.format(timestamp)
}

export function formatTimeIn(clock: Clock, timestamp: number): string {
  return createFormats({ ...settings, clock }).time.format(timestamp)
}

function dayDiff(timestamp: number): number {
  const startOfDay = (date: Date) =>
    new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  return Math.round(
    (startOfDay(new Date()) - startOfDay(new Date(timestamp))) / 86_400_000
  )
}

/** The shortest that tells when: the time, the day of the week or the date */
export function formatShort(timestamp: number): string {
  const days = dayDiff(timestamp)
  if (days <= 0) return formats.time.format(timestamp)
  if (days < 7) return formats.weekdayShort.format(timestamp)
  if (new Date(timestamp).getFullYear() === new Date().getFullYear())
    return formats.day.format(timestamp)
  return formats.dayYear.format(timestamp)
}

/** The part of a list, newest first, that it belongs to */
export function formatAge(timestamp: number): string {
  const days = dayDiff(timestamp)
  if (days <= 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days < 7) return "Previous 7 days"
  return "Older"
}

export function formatDay(timestamp: number): string {
  const days = dayDiff(timestamp)
  if (days === 0) return "Today"
  if (days === 1) return "Yesterday"
  if (days > 1 && days < 7) return formats.weekday.format(timestamp)
  if (new Date(timestamp).getFullYear() === new Date().getFullYear())
    return formats.day.format(timestamp)
  return formats.dayYear.format(timestamp)
}

// A date closer than that is of the only year that it can be
const CLEAR_YEAR_DAYS = 180

// Further away the date says more
const NEAR_DAYS = 60

/** The day of an event and its time, if it has one */
export function formatWhen(when: ZernoWhen, { long = false } = {}): string {
  const start = startOf(when).getTime()
  const days = dayDiff(start)
  let day = formats.weekdayDay.format(start)
  if (long) day = formats.weekday.format(start)
  if (Math.abs(days) > CLEAR_YEAR_DAYS) {
    day += ` ${new Date(start).getFullYear()}`
  }
  if (days === 0) day = "Today"
  if (days === -1) day = "Tomorrow"
  const parts = [day]
  if ("at" in when) parts.push(formats.time.format(start))
  if (long && days < -1 && days >= -NEAR_DAYS) parts.push(`in ${-days} days`)
  return parts.join(", ")
}

/** The time in another zone, with its day if that is another one too */
export function formatTimeThere(at: number, zone: string): string | undefined {
  const there = createFormats(settings, zone)
  const time = there.time.format(at)
  const day = there.weekdayDay.format(at)
  if (day !== formats.weekdayDay.format(at)) return `${day}, ${time}`
  if (time === formats.time.format(at)) return undefined
  return time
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

// Just after midnight "yesterday" would be a surprise
const HOURS_AGO = 6

export function formatAgo(timestamp: number): string {
  const minutes = Math.floor((Date.now() - timestamp) / 60_000)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.floor(minutes / 60)
  if (hours < HOURS_AGO || dayDiff(timestamp) <= 0) return `${hours} h ago`
  return formatDaysAgo(timestamp)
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

export function formatTime(timestamp: number): string {
  return formats.time.format(timestamp)
}

/** An hour of a clock, "19" or "7 PM", from the "19" of "19:30" */
export function formatHour(hour: string): string {
  if (settings.clock === 24) return hour
  return `${Number(hour) % 12 || 12} ${Number(hour) < 12 ? "AM" : "PM"}`
}

/** What the clock shows at "19:30", on whichever day */
export function formatClock(time: string): string {
  return formatTime(new Date(`2027-01-01T${time}`).getTime())
}

const CLOCK_PATTERN = /^(\d{1,2})[:. ]?(\d{2})?\s*(?:([ap])\.?m\.?)?$/i

/**
 * "19:30" from what someone typed: "19:30", "1930", "19" or "7:30 pm", whichever
 * clock they have. Empty when nothing is typed, `undefined` when it is no time
 */
export function parseClock(text: string): string | undefined {
  if (!text.trim()) return ""
  const match = CLOCK_PATTERN.exec(text.trim())
  if (!match) return undefined
  const [, hours, minutes = "00", half] = match
  let hour = Number(hours)
  if (half) {
    if (hour < 1 || hour > 12) return undefined
    hour = (hour % 12) + (half.toLowerCase() === "p" ? 12 : 0)
  }
  if (hour > 23 || Number(minutes) > 59) return undefined
  return `${String(hour).padStart(2, "0")}:${minutes}`
}

export function formatDateTime(timestamp: number): string {
  return `${formatDate(timestamp)}, ${formatTime(timestamp)}`
}

export function formatTimestamp(timestamp: number): {
  date?: string
  time: string
} {
  if (dayDiff(timestamp) === 0) return { time: formats.time.format(timestamp) }
  return { date: formatDay(timestamp), time: formats.time.format(timestamp) }
}

// MARK: formatSize

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  const megabytes = bytes / 1024 / 1024
  if (megabytes < 1024) return `${Number(megabytes.toFixed(1))} MB`
  return `${Number((megabytes / 1024).toFixed(1))} GB`
}

// MARK: formatDuration

/** As a player shows it, "0:09" */
export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  const rest = String(Math.floor(seconds % 60)).padStart(2, "0")
  return `${minutes}:${rest}`
}

// MARK: shortId

export function shortId(id: string, head = 8, tail = 6): string {
  if (id.length <= head + tail) return id
  return `${id.slice(0, head)}...${id.slice(-tail)}`
}

// MARK: accountColor

export function accountColor(id: string, dimColor = false): string {
  const bytes = fromHex(id)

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
