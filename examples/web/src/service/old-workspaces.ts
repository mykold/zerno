// What accounts from before version 4 have, only for the migrations
import type { AutomergeUrl } from "zerno-core"

import type { ZernoWorkspace } from "./workspaces.js"

/** What an account from before version 4 calls the links in it */
export interface OldLinks {
  channels?: AutomergeUrl[]
  saved?: AutomergeUrl
  profile?: AutomergeUrl
}

export function renameLinks(d: ZernoWorkspace & OldLinks): void {
  d.channelUrls = [...d.channels!]
  if (d.saved) d.savedUrl = d.saved
  d.profileUrl = d.profile!
  delete d.channels
  delete d.saved
  delete d.profile
}

/** Fields that came one by one, so an older account can be without any of them */
export function addMissing(d: ZernoWorkspace): void {
  d.order ??= {}
  d.invites ??= {}
  d.audience ??= {}
  d.recentEmoji ??= []
}
