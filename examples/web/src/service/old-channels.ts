// Channels of version 1. They stay readable until an admin opens them, which
// may never happen. What only they have is known to this file alone
import type { AutomergeUrl } from "zerno-core"

import type { AboutChannel, ZernoChannel, ZernoInvite } from "./channels.js"
import type { ZernoShared } from "./contents.js"
import type { ZernoNoteInfo } from "./notes.js"

/** Everyone who can write could change all of it, so nobody writes it now */
export interface OldChannel extends AboutChannel {
  version?: 1
}

interface StoredOldChannel extends OldChannel {
  notes?: Record<AutomergeUrl /* ZernoNote */, ZernoNoteInfo>
  invites?: Record<string /* Invite id */, ZernoInvite>
}

/** Not by the version: a newer channel is not an old one */
export function isOldChannel<T extends ZernoChannel>(
  channel: T
): channel is Extract<T, OldChannel> {
  return !("shared" in channel)
}

/** Its parts as version 2 keeps them */
export function splitOldChannel(channel: OldChannel): {
  about: AboutChannel
  shared: ZernoShared
} {
  const { notes = {}, invites = {}, ...about }: StoredOldChannel = channel
  return { about, shared: { notes, invites } }
}
