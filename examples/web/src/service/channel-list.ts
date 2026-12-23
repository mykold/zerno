import type { AutomergeUrl, DocHandle } from "zerno-core"
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing"

import type { ZernoChannel } from "./channels.js"
import type { ZernoWorkspace } from "./workspaces.js"

/** Your channels: only which ones, their order and what you have read there */
export interface ZernoChannelList {
  // TODO: Consider replacing with a map-based set (`Record<AutomergeUrl, true>`) for O(1) lookups
  channels: AutomergeUrl[]
  // Sorts the channels: moving one writes only its own key, so two devices can
  // move channels at the same time
  order?: Record<AutomergeUrl /* channel */, string>
  // The channel for what you save, only you are in it. Also in `channels`, so
  // one that another device made at the same time stays an ordinary channel
  saved?: AutomergeUrl /* ZernoChannel */
  lastRead: Record<AutomergeUrl, Record<string /* Account id */, number>>
}

/**
 * Your channels in your order, each one once. Those without a key were added
 * before there was an order, they come last
 */
export function orderedChannels(
  channels: AutomergeUrl[],
  order: ZernoChannelList["order"] = {}
): AutomergeUrl[] {
  return [...new Set(channels)].sort((a, b) => {
    const [keyA, keyB] = [order[a], order[b]]
    if (!keyA && !keyB) return 0
    if (!keyA) return 1
    if (!keyB) return -1
    // Two devices can give the same key
    if (keyA === keyB) return a < b ? -1 : 1
    return keyA < keyB ? -1 : 1
  })
}

/** Adds the channel above the others */
export function addToList(d: ZernoChannelList, channel: AutomergeUrl): void {
  const first = orderedChannels(d.channels, d.order).at(0)
  d.channels.push(channel)
  d.order ??= {}
  d.order[channel] = generateKeyBetween(null, first && d.order[first])
}

export class ChannelListService {
  async open(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    if (args.workspace.fullDoc().channels.some((c) => c === args.channel.url)) {
      throw new Error("Channel already opened in your workspace")
    }
    await args.workspace.change((d) => addToList(d, args.channel.url))
  }

  /** Moves the channel to the place `index` of your list */
  async move(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelUrl: AutomergeUrl
    index: number
  }): Promise<void> {
    const { channels, order = {}, saved } = args.workspace.fullDoc()
    const urls = orderedChannels(channels, order).filter(
      (url) => url !== args.channelUrl && url !== saved
    )
    urls.splice(args.index, 0, args.channelUrl)

    const isFirst = args.index === 0
    const isLast = args.index === urls.length - 1
    const from = isFirst ? null : order[urls[args.index - 1]]
    const to = isLast ? null : order[urls[args.index + 1]]

    await args.workspace.change((d) => {
      d.order ??= {}
      const fits =
        from !== undefined && to !== undefined && (!from || !to || from < to)
      if (fits) {
        d.order[args.channelUrl] = generateKeyBetween(from, to)
        return
      }
      // A neighbour has no key yet, or both have the same one
      const keys = generateNKeysBetween(null, null, urls.length)
      for (const [i, url] of urls.entries()) d.order[url] = keys[i]
    })
  }

  /** Never moves back, so an older tab cannot unread what another read */
  markRead(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelUrl: AutomergeUrl
    until: Record<string /* Account id */, number>
  }): void {
    const read = args.workspace.fullDoc().lastRead[args.channelUrl] ?? {}
    const newer = Object.entries(args.until).filter(
      ([author, until]) => until > (read[author] ?? 0)
    )
    if (newer.length === 0) return

    args.workspace.change((d) => {
      d.lastRead[args.channelUrl] ??= {}
      const channel = d.lastRead[args.channelUrl]
      for (const [author, until] of newer) channel[author] = until
    })
  }

  /** The channel has another address since it was upgraded */
  async replace(args: {
    workspace: DocHandle<ZernoWorkspace>
    from: AutomergeUrl
    to: AutomergeUrl
  }): Promise<void> {
    const { from, to } = args
    await args.workspace.change((d) => {
      const before = args.workspace.fullDoc()
      const index = d.channels.indexOf(from)
      if (index === -1) return
      // Set in place: two devices that do it at once do not add it twice
      if (d.channels.includes(to)) d.channels.splice(index, 1)
      else d.channels[index] = to
      if (d.saved === from) d.saved = to
      for (const field of ["order", "lastRead", "drafts"] as const) {
        const map = d[field]
        if (!map?.[from]) continue
        // An object that is in a document already cannot be put there again
        map[to] ??= structuredClone(before[field]![from])
        delete map[from]
      }
    })
  }

  async close(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelUrl: AutomergeUrl
  }): Promise<void> {
    await args.workspace.change((d) => {
      // Two devices that added it at the same time left it here twice
      for (let i = d.channels.length - 1; i >= 0; i--) {
        if (d.channels[i] === args.channelUrl) d.channels.splice(i, 1)
      }
      delete d.order?.[args.channelUrl]
    })
  }
}
