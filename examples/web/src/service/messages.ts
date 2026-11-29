import type { ImmutableString } from "@automerge/automerge-repo"

export interface ZernoMessage {
  id: string
  content: ImmutableString
  // We store the author explicitly here because `findMessages` merges
  // all message lists into a single array.
  author: string /* Inherited from ZernoMessageList, @automerge/automerge-repo-keyhive:Identifier */
  createdAt: number
  editedAt?: number
  replyTo?: string /* ZernoMessage.id, from any message list */
}

// Only the author writes their message list, so reactions to everyone's
// messages live in the list of whoever reacted
export interface ZernoMessageList {
  messages: ZernoMessage[]
  reactions?: Record<string /* ZernoMessage.id */, string[] /* emoji */> // Missing in old lists
}
