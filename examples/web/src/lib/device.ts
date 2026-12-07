import type { ZernoDevice } from "@/service"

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

function systemOf(ua: string): string {
  if (/Windows/.test(ua)) return "Windows"
  if (/Android/.test(ua)) return "Android"
  if (/iPhone|iPad|iPod/.test(ua)) return "iOS"
  if (/Macintosh/.test(ua)) return "macOS"
  if (/Linux/.test(ua)) return "Linux"
  return "unknown system"
}

export function detectDevice(): Pick<ZernoDevice, "kind" | "name"> {
  const ua = navigator.userAgent
  return {
    kind: kindOf(ua),
    name: `${browserOf(ua)} on ${systemOf(ua)}`,
  }
}
