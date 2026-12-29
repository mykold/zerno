import {
  isValidAutomergeUrl,
  type AutomergeUrl,
} from "@automerge/automerge-repo"
import { matchPath } from "react-router"

import type { ZernoFile } from "../service/files.js"

/** What the pane with the notes shows */
export type NotesView = "list" | "deleted" | AutomergeUrl

const DETAILS = [
  "channel",
  "edit",
  "add",
  "add-by-code",
  "add-from-contacts",
  "invites",
  "file-stores",
] as const

/** What the pane about the channel shows */
export type DetailsView =
  { name: (typeof DETAILS)[number] } | { name: "member" | "invite"; id: string }

/**
 * Everything in a channel has an address of its own, for those who are already
 * in the channel. `app-router.tsx` lists them
 */
export interface ChannelLink {
  channelUrl: AutomergeUrl
  messageId?: string
  notes?: NotesView
  details?: DetailsView
}

export interface NoteLink {
  channelUrl: AutomergeUrl
  noteUrl: AutomergeUrl
}

function detailsPath(view: DetailsView): string {
  if (view.name === "channel") return "/details"
  if (view.name === "member") return `/details/members/${view.id}`
  if (view.name === "invite") return `/details/invites/${view.id}`
  return `/details/${view.name}`
}

function parseDetails(name?: string, id?: string): DetailsView {
  if (name === "members" && id) return { name: "member", id }
  if (name === "invites" && id) return { name: "invite", id }
  return { name: DETAILS.find((view) => view === name) ?? "channel" }
}

export function channelPath(link: ChannelLink): string {
  const path = `/channels/${link.channelUrl}`
  if (link.messageId) return `${path}/messages/${link.messageId}`
  if (link.notes === "list") return `${path}/notes`
  if (link.notes) return `${path}/notes/${link.notes}`
  if (link.details) return path + detailsPath(link.details)
  return path
}

export function parseChannelPath(pathname: string): ChannelLink | undefined {
  const match = matchPath("/channels/:channelUrl/:part?/:name?/:id?", pathname)
  if (!match) return undefined
  const { channelUrl, part, name, id } = match.params
  if (!isValidAutomergeUrl(channelUrl)) return undefined

  if (part === "messages") return { channelUrl, messageId: name }
  if (part === "details") return { channelUrl, details: parseDetails(name, id) }
  if (part === "notes") {
    if (name === "deleted" || isValidAutomergeUrl(name)) {
      return { channelUrl, notes: name }
    }
    return { channelUrl, notes: "list" }
  }
  return { channelUrl }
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
  if (pathInApp(href) === undefined) return undefined
  return parseChannelPath(new URL(href).pathname)
}

/** The note that a link leads to */
export function noteOf(link: ChannelLink | undefined): NoteLink | undefined {
  if (!link?.notes || link.notes === "list" || link.notes === "deleted") {
    return undefined
  }
  return { channelUrl: link.channelUrl, noteUrl: link.notes }
}

/** The note that a message shares, when there is nothing else in it */
export function sharedNote(content: string): NoteLink | undefined {
  // Most messages are not links, and there are many of them
  if (!content.startsWith(location.origin) || /\s/.test(content)) {
    return undefined
  }
  return noteOf(parseChannelLink(content))
}

// MARK: Files

/** A file in the text of a note. Its address has all that is known about it */
export interface FileLink {
  channelUrl: AutomergeUrl
  file: ZernoFile
}

export function fileLink({ channelUrl, file }: FileLink): string {
  const about = new URLSearchParams({
    name: file.name,
    type: file.type,
    size: String(file.size),
  })
  if (file.photo) {
    about.set("width", String(file.photo.width))
    about.set("height", String(file.photo.height))
  }
  // A bracket would end the link in Markdown
  const query = String(about).replace(/\(/g, "%28").replace(/\)/g, "%29")
  return `${location.origin}/channels/${channelUrl}/files/${file.list}/${file.id}?${query}`
}

// Anyone in the channel can write any address
export function parseFileLink(href: string): FileLink | undefined {
  if (pathInApp(href) === undefined) return undefined
  const { pathname, searchParams } = new URL(href)
  const match = matchPath("/channels/:channelUrl/files/:list/:id", pathname)
  if (!match) return undefined
  const { channelUrl, list, id } = match.params
  const size = Number(searchParams.get("size"))
  if (!isValidAutomergeUrl(channelUrl) || !isValidAutomergeUrl(list)) {
    return undefined
  }
  if (!id || !Number.isSafeInteger(size) || size < 0) return undefined

  const file: ZernoFile = {
    id,
    list,
    name: searchParams.get("name") || "File",
    type: searchParams.get("type") ?? "",
    size,
  }
  const width = Number(searchParams.get("width"))
  const height = Number(searchParams.get("height"))
  if (width > 0 && height > 0 && width < Infinity && height < Infinity) {
    file.photo = { width, height, preview: new Uint8Array() }
  }
  return { channelUrl, file }
}
