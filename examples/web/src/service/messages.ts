import type { AutomergeUrl, ImmutableString } from "@automerge/automerge-repo"

import { isPhoto, type ZernoFile } from "./files.js"

// Every page is a document with its own keys, and keyhive slows down with the
// square of their number; a page of 300 opens about as fast as one of 100
export const PAGE_SIZE = 300

export interface ZernoMessage {
  id: string
  content: ImmutableString
  // We store the author explicitly here because `findMessages` merges
  // all message lists into a single array.
  author: string /* Inherited from ZernoMessageList */
  clock: number
  createdAt: number
  editedAt?: number
  replyTo?: string /* ZernoMessage.id, from any message list */
  files?: ZernoFile[]
}

// Only the author writes their message list, so reactions to everyone's
// messages live in the list of whoever reacted
export interface ZernoMessageList {
  author: string /* Account id */
  messages: ZernoMessage[]
  reactions: Record<string /* ZernoMessage.id */, string[] /* emoji */>
  clock: number /* ZernoMessage.clock */
  previous?: AutomergeUrl /* ZernoMessageList */
  // Reactions stay in the page that was the newest when they were made. A page
  // from before that has a copy of all the older ones instead
  keepsReactions?: boolean
}

export function compareMessages(a: ZernoMessage, b: ZernoMessage): number {
  return (
    a.clock - b.clock ||
    a.author.localeCompare(b.author) ||
    a.id.localeCompare(b.id)
  )
}

/** The message as one line of text, also when it has only files */
export function messageText(message: ZernoMessage): string {
  if (message.content.val) return message.content.val
  const files = message.files ?? []
  if (files.length === 0) return ""
  if (files.every(isPhoto)) {
    return files.length === 1 ? "Photo" : `${files.length} photos`
  }
  return files.length === 1 ? files[0].name : `${files.length} files`
}
