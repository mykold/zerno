import type { AutomergeUrl, DocHandle } from "zerno-core"
import { Power, accountId, decodeContactCard } from "zerno-core"
import type { Account, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import { DraftService, type ZernoDraft } from "./drafts.js"

const RECENT_EMOJI_MAX = 16

export interface ZernoWorkspace {
  account: string /* Identifier hex */
  // TODO: Consider replacing with a map-based set (`Record<AutomergeUrl, true>`) for O(1) lookups
  channels: AutomergeUrl[]
  contacts: Record<string /* Identifier */, ZernoContact>
  lastRead: Record<AutomergeUrl, Record<string /* Identifier */, number>>
  devices: Record<string /* Device Identifier */, ZernoDevice>
  drafts: Record<AutomergeUrl /* channel */, ZernoDraft>
  recentEmoji: string[]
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

export class WorkspaceService {
  private readonly zerno: Zerno
  public readonly drafts = new DraftService()

  constructor(zerno: Zerno) {
    this.zerno = zerno
  }

  async openChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    if (args.workspace.fullDoc().channels.some((c) => c === args.channel.url)) {
      throw new Error("Channel already opened in your workspace")
    }
    await args.workspace.change((d) => d.channels.push(args.channel.url))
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
    until: Record<string /* Identifier */, number>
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

  async create(): Promise<DocHandle<ZernoWorkspace>> {
    const account = await this.zerno.accounts.create()
    const workspace = await this.zerno.documents.create<ZernoWorkspace>({
      account: accountId(account),
      channels: [],
      contacts: {},
      devices: {},
      lastRead: {},
      drafts: {},
      recentEmoji: [],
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
    const account = await this.zerno.accounts.find(args.workspace.fullDoc().account)
    await this.zerno.accounts.link({
      account,
      contactCard: decodeContactCard(args.code.trim()),
    })
  }

  async unlinkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    device: string
  }): Promise<void> {
    const account = await this.zerno.accounts.find(args.workspace.fullDoc().account)
    await this.zerno.accounts.unlink({ account, device: args.device })
    await args.workspace.change((d) => delete d.devices[args.device])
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

  /** Puts `emoji` first, workspaces created before it have no list */
  rememberEmoji(args: {
    workspace: DocHandle<ZernoWorkspace>
    emoji: string
  }): void {
    const recent = args.workspace.fullDoc().recentEmoji ?? []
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
    return await this.zerno.documents.find<ZernoWorkspace>(id, { signal })
  }

  async createChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    name: string
  }): Promise<DocHandle<ZernoChannel>> {
    const owner = args.workspace.fullDoc().account
    const account = await this.zerno.accounts.find(owner)

    // Every device of the account administers the group
    const group = await this.zerno.groups.create({ admin: account })

    const channel = await this.zerno.documents.create<ZernoChannel>({
      name: args.name,
      group,
      owner,
      messages: {},
    })
    await this.zerno.groups.addDocument({
      group,
      id: channel.url,
      power: Power.edit(),
    })

    await args.workspace.change((d) => d.channels.push(channel.url))
    return channel
  }

  async editChannel(args: { channel: DocHandle<ZernoChannel>; name: string }) {
    if (!args.name.trim()) throw new Error("Channel name cannot be empty")
    if (args.channel.fullDoc().name === args.name) return
    await args.channel.change((d) => (d.name = args.name))
  }

  async closeChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelId: AutomergeUrl
  }): Promise<void> {
    // Remove the channel from the workspace
    await args.workspace.change((d) => {
      const index = d.channels.indexOf(args.channelId)
      if (index !== -1) d.channels.splice(index, 1)
    })
  }

  async grantChannel(args: {
    channel: DocHandle<ZernoChannel>
    member: { code: string } | { account: string /* Account id */ }
    power: Power
  }) {
    let account: Account
    if ("code" in args.member) {
      account = await this.zerno.accounts.receive(args.member.code.trim())
    } else {
      account = await this.zerno.accounts.find(args.member.account)
    }

    // Membership in the group grants power over all of the channel's
    // documents, including the ones created later
    await this.zerno.groups.grant({
      group: args.channel.fullDoc().group,
      member: account,
      power: args.power,
    })
  }
}
