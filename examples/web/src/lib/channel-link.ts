import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"

/** Shows a channel or one of its messages to those who are already in it */
export interface ChannelLink {
  channel: AutomergeUrl
  message?: string /* ZernoMessage.id */
}

export function channelLink({ channel, message }: ChannelLink): string {
  const link = `${location.origin}/channels/${channel}`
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
  return { channel, message: searchParams.get("message") ?? undefined }
}
