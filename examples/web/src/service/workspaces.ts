import { Power, accountId, decodeContactCard } from "zerno-core"
import type {
  AutomergeUrl,
  DocHandle,
  Versioned,
  VersionedDocuments,
  Zerno,
} from "zerno-core"
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing"

import type { ZernoChannel } from "./channels.js"
import type { ZernoDraft } from "./drafts.js"
import {
  DEFAULT_PRIVACY,
  type ProfileService,
  type ZernoAvatar,
  type ZernoPrivacy,
} from "./profiles.js"

const RECENT_EMOJI_MAX = 16

export interface ZernoWorkspace extends Versioned {
  account: string /* Account id */
  // TODO: Consider replacing with a map-based set (`Record<AutomergeUrl, true>`) for O(1) lookups
  channels: AutomergeUrl[]
  contacts: Record<string /* Account id */, ZernoContact>
  lastRead: Record<AutomergeUrl, Record<string /* Account id */, number>>
  devices: Record<string /* Device Identifier */, ZernoDevice>
  drafts: Record<AutomergeUrl /* channel */, ZernoDraft>
  recentEmoji: string[]
  // Links of invites this account created that nobody has used yet
  invites?: Record<string /* Invite identity */, string /* link */>
  // TODO(old-accounts): `profile` and `privacy` are required once every account
  // has version 2
  profile?: AutomergeUrl /* ZernoProfile */
  privacy?: ZernoPrivacy
  // Sorts the channels: moving one writes only its own key, so two devices can
  // move channels at the same time
  order?: Record<AutomergeUrl /* channel */, string>
  // The channel for what you save, only you are in it. Also in `channels`, so
  // one that another device made at the same time stays an ordinary channel
  saved?: AutomergeUrl /* ZernoChannel */
  // Who can know where your devices signal that they are online
  audience?: Record<string /* GroupId */, string[] /* Account ids */>
}

export interface ZernoDevice {
  kind: "phone" | "tablet" | "desktop"
  name: string
  added: number /* ms */
}

// What you know about someone, only you see it
export interface ZernoContact {
  name?: string
  note?: string
}

/**
 * Your channels in your order, each one once. Those without a key were added
 * before there was an order, they come last
 */
export function orderedChannels(
  channels: AutomergeUrl[],
  order: ZernoWorkspace["order"] = {}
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
export function addChannel(d: ZernoWorkspace, channel: AutomergeUrl): void {
  const first = orderedChannels(d.channels, d.order).at(0)
  d.channels.push(channel)
  d.order ??= {}
  d.order[channel] = generateKeyBetween(null, first && d.order[first])
}

export class WorkspaceService {
  private readonly zerno: Zerno
  private readonly profiles: ProfileService
  readonly documents: VersionedDocuments<ZernoWorkspace>

  constructor(zerno: Zerno, profiles: ProfileService) {
    this.zerno = zerno
    this.profiles = profiles
    this.documents = zerno.documents.versioned<ZernoWorkspace>({
      version: 2,
      migrations: {
        2: { edit: (workspace) => this.addProfile(workspace) },
      },
    })
  }

  // TODO(old-accounts): accounts from before 2026-12-16 have neither
  private async addProfile(workspace: DocHandle<ZernoWorkspace>) {
    const { account, profile } = workspace.fullDoc()
    const url = profile ?? (await this.profiles.create({ account })).url
    return (d: ZernoWorkspace) => {
      d.profile ??= url
      d.privacy ??= { ...DEFAULT_PRIVACY }
    }
  }

  async openChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    if (args.workspace.fullDoc().channels.some((c) => c === args.channel.url)) {
      throw new Error("Channel already opened in your workspace")
    }
    await args.workspace.change((d) => addChannel(d, args.channel.url))
  }

  /** Moves the channel to the place `index` of your list */
  async moveChannel(args: {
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

  /** Empty fields are removed, and so is a contact left with none */
  editContact(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
    contact: ZernoContact
  }): void {
    const { name, note } = args.contact
    args.workspace.change((d) => {
      if (!name && !note) {
        delete d.contacts[args.id]
        return
      }
      d.contacts[args.id] = {
        ...(name && { name }),
        ...(note && { note }),
      }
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

  async create(args: {
    privacy: ZernoPrivacy
    name?: string
    avatar?: ZernoAvatar
  }): Promise<DocHandle<ZernoWorkspace>> {
    const account = await this.zerno.accounts.create()
    const profile = await this.profiles.create({
      account: accountId(account),
      name: args.name,
      avatar: args.avatar,
    })
    const workspace = await this.documents.create({
      account: accountId(account),
      channels: [],
      order: {},
      contacts: {},
      devices: {},
      lastRead: {},
      drafts: {},
      recentEmoji: [],
      profile: profile.url,
      privacy: args.privacy,
    })
    await this.zerno.power.grant({
      id: workspace.url,
      member: account,
      power: Power.edit(),
    })
    return workspace
  }

  async findLinked(
    checked: Set<AutomergeUrl>
  ): Promise<AutomergeUrl | undefined> {
    for (const url of await this.zerno.accounts.reachable()) {
      if (checked.has(url)) continue
      const handle = await this.zerno.documents
        .find<Partial<ZernoWorkspace>>(url, {
          signal: AbortSignal.timeout(10_000),
        })
        .catch(() => undefined)
      if (!handle) continue

      checked.add(url)
      const doc = handle.fullDoc()
      if (doc.account && doc.channels) return url
    }
    return undefined
  }

  async accountCode(id: string /* Account id */): Promise<string> {
    const account = await this.zerno.accounts.find(id)
    return await this.zerno.accounts.code(account)
  }

  async linkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    code: string
  }): Promise<void> {
    const account = await this.zerno.accounts.find(
      args.workspace.fullDoc().account
    )
    await this.zerno.accounts.link({
      account,
      contactCard: decodeContactCard(args.code.trim()),
    })
  }

  async unlinkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    device: string
  }): Promise<void> {
    const account = await this.zerno.accounts.find(
      args.workspace.fullDoc().account
    )
    await this.zerno.accounts.unlink({ account, device: args.device })
    await args.workspace.change((d) => delete d.devices[args.device])
    await this.profiles.moveOnline(args.workspace)
  }

  rememberDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    kind: ZernoDevice["kind"]
    name: string
  }): void {
    const id = this.zerno.identity.id("string")
    if (args.workspace.fullDoc().devices[id]) return
    args.workspace.change((d) => {
      d.devices[id] = { kind: args.kind, name: args.name, added: Date.now() }
    })
  }

  editDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
    kind: ZernoDevice["kind"]
    name: string
  }): void {
    const name = args.name.trim()
    if (!name) throw new Error("Device name cannot be empty")
    args.workspace.change((d) => {
      const device = d.devices[args.id]
      device.kind = args.kind
      device.name = name
    })
  }

  /** Puts `emoji` first */
  rememberEmoji(args: {
    workspace: DocHandle<ZernoWorkspace>
    emoji: string
  }): void {
    const recent = args.workspace.fullDoc().recentEmoji
    if (recent[0] === args.emoji) return
    const next = [...new Set([args.emoji, ...recent])]
    args.workspace.change((d) => {
      d.recentEmoji = next.slice(0, RECENT_EMOJI_MAX)
    })
  }

  async find(
    id: AutomergeUrl,
    timeout: number = 60_000 /* ms */
  ): Promise<DocHandle<ZernoWorkspace>> {
    const signal = AbortSignal.timeout(timeout)
    return await this.documents.find(id, { signal })
  }

  /** The channel has another address since it was upgraded */
  async replaceChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    from: AutomergeUrl
    to: AutomergeUrl
  }): Promise<void> {
    const { from, to } = args
    await args.workspace.change((d) => {
      const index = d.channels.indexOf(from)
      if (index === -1) return
      // Set in place: two devices that do it at once do not add it twice
      if (d.channels.includes(to)) d.channels.splice(index, 1)
      else d.channels[index] = to
      if (d.saved === from) d.saved = to
      for (const map of [d.order, d.lastRead, d.drafts]) {
        if (!map?.[from]) continue
        map[to] ??= JSON.parse(JSON.stringify(map[from]))
        delete map[from]
      }
    })
  }

  async closeChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelId: AutomergeUrl
  }): Promise<void> {
    await args.workspace.change((d) => {
      // Two devices that added it at the same time left it here twice
      for (let i = d.channels.length - 1; i >= 0; i--) {
        if (d.channels[i] === args.channelId) d.channels.splice(i, 1)
      }
      delete d.order?.[args.channelId]
    })
  }
}
