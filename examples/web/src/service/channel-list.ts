import type { AutomergeUrl, DocHandle } from "zerno-core"
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing"

import type { ZernoChannel } from "./channels.js"
import type { ZernoWorkspace } from "./workspaces.js"

/** Your channels: only which ones, their order and what you have read there */
export interface ZernoChannelList {
  // TODO: Consider replacing with a map-based set (`Record<AutomergeUrl, true>`) for O(1) lookups
  channelUrls: AutomergeUrl[]
  // Sorts the channels: moving one writes only its own key, so two devices can
  // move channels at the same time
  order: Record<AutomergeUrl /* channel */, string>
  // The channel for what you save, only you are in it. Also in `channelUrls`, so
  // one that another device made at the same time stays an ordinary channel
  savedUrl?: AutomergeUrl /* ZernoChannel */
  lastRead: Record<AutomergeUrl, Record<string /* Account id */, number>>
}

/**
 * Your channels in your order, each one once. Those without a key were added
 * before there was an order, they come last
 */
export function orderedChannels(
  channelUrls: AutomergeUrl[],
  order: ZernoChannelList["order"]
): AutomergeUrl[] {
  return [...new Set(channelUrls)].sort((a, b) => {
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
export function addToList(d: ZernoChannelList, channelUrl: AutomergeUrl): void {
  const firstUrl = orderedChannels(d.channelUrls, d.order).at(0)
  d.channelUrls.push(channelUrl)
  d.order[channelUrl] = generateKeyBetween(null, firstUrl && d.order[firstUrl])
}

// Parts of the workspace with the address of a channel as a key
const MOVED = ["order", "lastRead", "drafts", "notesRead"] as const

export class ChannelListService {
  async open(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    if (args.workspace.fullDoc().channelUrls.includes(args.channel.url)) {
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
    const { channelUrls, order, savedUrl } = args.workspace.fullDoc()
    const urls = orderedChannels(channelUrls, order).filter(
      (url) => url !== args.channelUrl && url !== savedUrl
    )
    urls.splice(args.index, 0, args.channelUrl)

    const isFirst = args.index === 0
    const isLast = args.index === urls.length - 1
    const from = isFirst ? null : order[urls[args.index - 1]]
    const to = isLast ? null : order[urls[args.index + 1]]

    await args.workspace.change((d) => {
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
    fromUrl: AutomergeUrl
    toUrl: AutomergeUrl
  }): Promise<void> {
    const { fromUrl, toUrl } = args
    await args.workspace.change((d) => {
      const before = args.workspace.fullDoc()
      const index = d.channelUrls.indexOf(fromUrl)
      if (index === -1) return
      // Set in place: two devices that do it at once do not add it twice
      if (d.channelUrls.includes(toUrl)) d.channelUrls.splice(index, 1)
      else d.channelUrls[index] = toUrl
      if (d.savedUrl === fromUrl) d.savedUrl = toUrl
      for (const field of MOVED) {
        const map = d[field]
        if (!map?.[fromUrl]) continue
        // An object that is in a document already cannot be put there again
        map[toUrl] ??= structuredClone(before[field]![fromUrl])
        delete map[fromUrl]
      }
    })
  }

  /** Returns the place that it had, for {@link reopen} */
  async close(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelUrl: AutomergeUrl
  }): Promise<string | undefined> {
    const place = args.workspace.fullDoc().order[args.channelUrl]
    await args.workspace.change((d) => {
      // Two devices that added it at the same time left it here twice
      for (let i = d.channelUrls.length - 1; i >= 0; i--) {
        if (d.channelUrls[i] === args.channelUrl) d.channelUrls.splice(i, 1)
      }
      delete d.order[args.channelUrl]
    })
    return place
  }

  /** Takes back {@link close} */
  async reopen(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelUrl: AutomergeUrl
    place: string | undefined
  }): Promise<void> {
    const { channelUrl, place } = args
    if (args.workspace.fullDoc().channelUrls.includes(channelUrl)) return
    await args.workspace.change((d) => {
      d.channelUrls.push(channelUrl)
      if (place) d.order[channelUrl] = place
    })
  }
}
