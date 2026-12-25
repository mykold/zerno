import type { ZernoDevice } from "@/service"
import { isDesktopApp } from "./desktop"

interface UserAgentData {
  mobile: boolean
}

function kindOf(ua: string): ZernoDevice["kind"] {
  const isIpad =
    /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)
  if (isIpad) return "tablet"
  if (/Android/.test(ua) && !/Mobile/.test(ua)) return "tablet"

  const data = (navigator as { userAgentData?: UserAgentData }).userAgentData
  if (data?.mobile) return "phone"
  if (/Mobi|iPhone|Android/.test(ua)) return "phone"
  return "desktop"
}

function browserOf(ua: string): string {
  if (/Edg\//.test(ua)) return "Edge"
  if (/OPR\//.test(ua)) return "Opera"
  if (/Firefox\//.test(ua)) return "Firefox"
  if (/Chrome\//.test(ua)) return "Chrome"
  if (/Safari\//.test(ua)) return "Safari"
  return "Browser"
}

export function systemOf(ua: string): string {
  if (/Windows/.test(ua)) return "Windows"
  if (/Android/.test(ua)) return "Android"
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS"
  if (/Macintosh/.test(ua)) return "macOS"
  if (/Linux/.test(ua)) return "Linux"
  return "unknown system"
}

export function isInstalled(): boolean {
  if (isDesktopApp) return true
  if (matchMedia("(display-mode: standalone)").matches) return true
  return (navigator as { standalone?: boolean }).standalone === true
}

export interface DetectedDevice {
  kind: ZernoDevice["kind"]
  name: string
  /** What builds before 2026-12-25 called it, the app like its browser */
  oldName: string
}

export function detectDevice(): DetectedDevice {
  const ua = navigator.userAgent
  const oldName = `${browserOf(ua)} on ${systemOf(ua)}`
  let name = oldName
  if (isInstalled()) name = `Zerno app on ${systemOf(ua)}`
  return { kind: kindOf(ua), name, oldName }
}
