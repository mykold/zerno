// The code goes after "#", so it never reaches the server
const MARK = "#link="

// URL-safe base64 needs no escaping, so the link and its QR code stay smaller
export function deviceLink(code: string): string {
  const safe = code.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  return `${location.origin}/${MARK}${safe}`
}

/** Takes a device link or a bare device code */
export function deviceCode(text: string): string {
  const trimmed = text.trim()
  const start = trimmed.indexOf(MARK)
  if (start === -1) return trimmed
  const safe = trimmed.slice(start + MARK.length)
  const code = safe.replace(/-/g, "+").replace(/_/g, "/")
  return code.padEnd(Math.ceil(code.length / 4) * 4, "=")
}

export function linkedCode(): string | undefined {
  if (!location.hash.startsWith(MARK)) return undefined
  return deviceCode(location.hash)
}

export function forgetLinkedCode(): void {
  history.replaceState(history.state, "", location.pathname + location.search)
}
