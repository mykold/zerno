import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"

/** Shows a channel, a message or a note in it to those who are already in it */
export interface ChannelLink {
  channel: AutomergeUrl
  message?: string /* ZernoMessage.id */
  note?: AutomergeUrl /* ZernoNote */
}

export type NoteLink = Required<Pick<ChannelLink, "channel" | "note">>

export function channelLink({ channel, message, note }: ChannelLink): string {
  const link = `${location.origin}/channels/${channel}`
  if (note) return `${link}?notes=${note}`
  if (!message) return link
  return `${link}?message=${message}`
}

/** What comes after the origin in a link to this app */
export function pathInApp(href: string): string | undefined {
  if (!URL.canParse(href)) return undefined
  const url = new URL(href)
  if (url.origin !== location.origin) return undefined
  return url.pathname + url.search + url.hash
}

export function parseChannelLink(href: string): ChannelLink | undefined {
  const path = pathInApp(href)
  if (!path) return undefined
  const { pathname, searchParams } = new URL(path, location.origin)
  const [, route, channel = ""] = pathname.split("/")
  if (route !== "channels" || !isValidAutomergeUrl(channel)) return undefined
  const note = searchParams.get("notes")
  return {
    channel,
    message: searchParams.get("message") ?? undefined,
    note: note && isValidAutomergeUrl(note) ? note : undefined,
  }
}

/** The note that a message shares, when there is nothing else in it */
export function sharedNote(content: string): NoteLink | undefined {
  // Most messages are not links, and there are many of them
  if (!content.startsWith(location.origin) || /\s/.test(content)) {
    return undefined
  }
  const link = parseChannelLink(content)
  return link?.note && { channel: link.channel, note: link.note }
}
