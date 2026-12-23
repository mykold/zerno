import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel, ZernoInvite } from "./channels.js"
import type { ZernoNoteInfo } from "./notes.js"

/** What everyone who can write in a channel changes together */
export interface ZernoShared {
  notes: Record<AutomergeUrl /* ZernoNote */, ZernoNoteInfo>
  invites: Record<string /* Invite identity */, ZernoInvite>
}

/**
 * What one device has in a channel. Only that device writes it, and keyhive
 * says whose it is, so nobody can hide or replace what someone else sent
 */
export interface ZernoIndex {
  account: string /* Account id */
  messages?: AutomergeUrl /* ZernoMessageList, the newest one */
  files?: AutomergeUrl /* ZernoFileList, the newest one */
  profile?: AutomergeUrl /* ZernoProfile */
}

export interface IndexInfo {
  url: AutomergeUrl /* ZernoIndex */
  device: string
  /** The accounts that have the device. The index says which one it is of */
  accounts: Set<string>
}

/** Everything in a channel, wherever it is kept */
export interface ChannelContent extends ZernoShared {
  messages: ZernoChannel["messages"]
  files: NonNullable<ZernoChannel["files"]>
  profiles: NonNullable<ZernoChannel["profiles"]>
  /** Devices whose index did not arrive yet */
  missing: number
}

export function contentOf(args: {
  channel: ZernoChannel
  shared: ZernoShared | undefined
  indexes: IndexInfo[]
  find: (url: AutomergeUrl) => ZernoIndex | undefined
}): ChannelContent {
  const { channel, shared } = args
  const content: ChannelContent = {
    // From before the channel had indexes
    messages: { ...channel.messages },
    files: { ...channel.files },
    profiles: { ...channel.profiles },
    // TODO(old-channels): only `shared` has them once every channel has version 2
    notes: shared?.notes ?? channel.notes ?? {},
    invites: shared?.invites ?? channel.invites ?? {},
    missing: 0,
  }
  for (const { url, device, accounts } of args.indexes) {
    const index = args.find(url)
    if (!index) {
      content.missing++
      continue
    }
    if (!accounts.has(index.account)) continue
    if (index.messages) content.messages[device] = index.messages
    if (index.files) content.files[device] = index.files
    if (index.profile) content.profiles[index.account] = index.profile
  }
  return content
}

export class ContentService {
  private readonly zerno: Zerno
  private readonly mine = new Map<
    AutomergeUrl /* ZernoChannel */,
    Promise<DocHandle<ZernoIndex>>
  >()

  constructor(zerno: Zerno) {
    this.zerno = zerno
  }

  /** One for each device that can or could write in the channel */
  async indexes(channel: ZernoChannel): Promise<IndexInfo[]> {
    const { group, directory, shared } = channel
    if (!directory) return [] // TODO(old-channels)
    const writers = await this.zerno.groups.holders({
      group,
      power: Power.edit(),
      through: directory,
    })
    const indexes = new Map<string /* Device Identifier */, IndexInfo>()
    for (const { url, device } of await this.zerno.groups.documents(
      directory
    )) {
      const accounts = writers.get(device)
      if (!accounts || url === shared) continue
      // A device has one, and a second one must look the same to everyone
      const known = indexes.get(device)
      if (known && known.url < url) continue
      indexes.set(device, { url, device, accounts })
    }
    return [...indexes.values()]
  }

  /** What of the channel is on this device now */
  async read(channel: DocHandle<ZernoChannel>): Promise<ChannelContent> {
    const doc = channel.fullDoc()
    return contentOf({
      channel: doc,
      shared: doc.shared && this.ready<ZernoShared>(doc.shared),
      indexes: await this.indexes(doc),
      find: (url) => this.ready<ZernoIndex>(url),
    })
  }

  private ready<T>(url: AutomergeUrl): T | undefined {
    const state = this.zerno.repo.query<T>(url).state()
    return state.status === "ready" ? state.handle.fullDoc() : undefined
  }

  async shared(
    channel: DocHandle<ZernoChannel>
  ): Promise<DocHandle<ZernoShared>> {
    const { shared } = channel.fullDoc()
    if (!shared) throw new Error("This channel is not upgraded yet")
    return await this.zerno.documents.find<ZernoShared>(shared)
  }

  /** The index of this device, created on first use */
  async index(
    channel: DocHandle<ZernoChannel>,
    account: string
  ): Promise<DocHandle<ZernoIndex>> {
    let index = this.mine.get(channel.url)
    if (!index) {
      index = this.findOrCreate(channel, account)
      this.mine.set(channel.url, index)
      index.catch(() => this.mine.delete(channel.url))
    }
    return await index
  }

  private async findOrCreate(
    channel: DocHandle<ZernoChannel>,
    account: string
  ): Promise<DocHandle<ZernoIndex>> {
    const { directory, previous } = channel.fullDoc()
    if (!directory) throw new Error("This channel is not upgraded yet")
    const device = this.zerno.identity.id("string")

    await this.zerno.groups.known(directory)
    const indexes = await this.indexes(channel.fullDoc())
    const known = indexes.find((index) => index.device === device)
    if (known) return await this.zerno.documents.find<ZernoIndex>(known.url)

    // What this device wrote after the channel was upgraded, before it knew
    let before = channel.fullDoc()
    if (previous) {
      before = (
        await this.zerno.documents.find<ZernoChannel>(previous)
      ).fullDoc()
    }
    const messages = before.messages[device]
    const files = before.files?.[device]
    const index = await this.zerno.documents.create<ZernoIndex>({
      account,
      ...(messages && { messages }),
      ...(files && { files }),
    })
    await this.zerno.groups.addDocument({
      group: directory,
      id: index.url,
      power: Power.read(),
    })
    return index
  }
}
