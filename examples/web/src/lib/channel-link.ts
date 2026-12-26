import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"
import { matchPath } from "react-router"

/** The same for the router, for links and for notifications */
export const CHANNEL_ROUTE = "/channels/:channelUrl/:messageId?"

/** Shows a channel, a message or a note in it to those who are already in it */
export interface ChannelLink {
  channelUrl: AutomergeUrl
  messageId?: string
  noteUrl?: AutomergeUrl
}

export type NoteLink = Required<Pick<ChannelLink, "channelUrl" | "noteUrl">>

export function channelPath(link: ChannelLink): string {
  const path = `/channels/${link.channelUrl}`
  if (link.noteUrl) return `${path}?notes=${link.noteUrl}`
  if (link.messageId) return `${path}/${link.messageId}`
  return path
}

export function channelLink(link: ChannelLink): string {
  return location.origin + channelPath(link)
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
  const { channelUrl, messageId } =
    matchPath(CHANNEL_ROUTE, pathname)?.params ?? {}
  if (!isValidAutomergeUrl(channelUrl)) return undefined

  const link: ChannelLink = { channelUrl }
  const noteUrl = searchParams.get("notes")
  if (messageId) link.messageId = messageId
  if (noteUrl && isValidAutomergeUrl(noteUrl)) link.noteUrl = noteUrl
  return link
}

/** The note that a message shares, when there is nothing else in it */
export function sharedNote(content: string): NoteLink | undefined {
  // Most messages are not links, and there are many of them
  if (!content.startsWith(location.origin) || /\s/.test(content)) {
    return undefined
  }
  const link = parseChannelLink(content)
  if (!link?.noteUrl) return undefined
  return { channelUrl: link.channelUrl, noteUrl: link.noteUrl }
}
