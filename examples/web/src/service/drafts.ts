import { updateText } from "@automerge/automerge-repo"
import type { AutomergeUrl, DocHandle } from "zerno-core"

import type { ZernoWorkspace } from "./workspaces.js"

export interface ZernoDrafts {
  drafts: Record<AutomergeUrl /* channel */, ZernoDraft>
}

// What you were writing in a channel, the same on all your devices
export interface ZernoDraft {
  content: string // Automerge text
  mentions?: Record<string /* label */, string /* Account id */>
  replyTo?: string /* message id */
  edit?: ZernoDraftEdit
}

export interface ZernoDraftEdit {
  id: string /* message id */
  content: string // Automerge text
}

/**
 * Most messages are sent before this, so their drafts are never written: every
 * change stays in the workspace and makes the start of the app slower. Leaving
 * the channel or the page writes at once
 */
export const DRAFT_PAUSE_MS = 5000

interface DraftArgs {
  workspace: DocHandle<ZernoWorkspace>
  channelUrl: AutomergeUrl
}

function draftOf(d: ZernoWorkspace, channelUrl: AutomergeUrl): ZernoDraft {
  d.drafts[channelUrl] ??= { content: "" }
  return d.drafts[channelUrl]
}

export class DraftService {
  mention(args: DraftArgs & { label: string; id: string }): void {
    args.workspace.change((d) => {
      const draft = draftOf(d, args.channelUrl)
      draft.mentions ??= {}
      draft.mentions[args.label] = args.id
    })
  }

  /** `undefined` stops replying */
  reply(args: DraftArgs & { replyTo: string | undefined }): void {
    args.workspace.change((d) => {
      const draft = draftOf(d, args.channelUrl)
      if (args.replyTo) draft.replyTo = args.replyTo
      else delete draft.replyTo
    })
  }

  /** After sending: an edit in progress stays */
  clear(args: DraftArgs): void {
    if (!args.workspace.fullDoc().drafts[args.channelUrl]) return
    args.workspace.change((d) => {
      const draft = draftOf(d, args.channelUrl)
      if (!draft.edit) {
        delete d.drafts[args.channelUrl]
        return
      }
      updateText(d, ["drafts", args.channelUrl, "content"], "")
      delete draft.mentions
      delete draft.replyTo
    })
  }

  edit(args: DraftArgs & { id: string; content: string }): void {
    args.workspace.change((d) => {
      draftOf(d, args.channelUrl).edit = { id: args.id, content: args.content }
    })
  }

  stopEdit(args: DraftArgs): void {
    if (!args.workspace.fullDoc().drafts[args.channelUrl]?.edit) return
    args.workspace.change((d) => {
      delete draftOf(d, args.channelUrl).edit
    })
  }
}
