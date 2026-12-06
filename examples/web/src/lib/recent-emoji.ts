const RECENT_KEY = "zerno-web.recent-emoji"
const RECENT_MAX = 16

// Kept on this device only, unlike everything else in the app
export function readRecentEmoji(): string[] {
  return JSON.parse(localStorage.getItem(RECENT_KEY) ?? "[]")
}

export function rememberRecentEmoji(emoji: string) {
  const recent = [...new Set([emoji, ...readRecentEmoji()])]
  localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, RECENT_MAX)))
}
