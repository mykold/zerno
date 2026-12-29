import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { CurrentChannel, ZernoChannel, ZernoInvite } from "./channels.js"
import type { ZernoNoteInfo } from "./notes.js"
import { isOldChannel, splitOldChannel } from "./old-channels.js"
import { isPush, type ZernoPush } from "./push-format.js"

export const DEVICE_KINDS = ["phone", "tablet", "desktop"] as const
export type DeviceKind = (typeof DEVICE_KINDS)[number]

/** What everyone who can write in a channel changes together */
export interface ZernoShared {
  notes: Record<AutomergeUrl /* ZernoNote */, ZernoNoteInfo>
  invites: Record<string /* Invite id */, ZernoInvite>
}

/**
 * What one device has in a channel. Only that device writes it, and keyhive
 * says whose it is, so nobody can hide or replace what someone else sent
 */
export interface ZernoIndex {
  account: string /* Account id */
  messages?: AutomergeUrl /* ZernoMessageList, the newest one */
  files?: AutomergeUrl /* ZernoFileList, the newest one */
  stickers?: AutomergeUrl /* ZernoStickerList, the newest one */
  profile?: AutomergeUrl /* ZernoProfile */
  /** Only while its account shows it */
  kind?: DeviceKind
  /** Missing if the device is not to be told about the channel */
  push?: ZernoPush
  /** Large files that it could not get, for whoever has them */
  wanted?: Record<string /* ZernoFile.id */, ZernoWanted>
}

export interface ZernoWanted {
  list: AutomergeUrl /* ZernoFileList */
  key: Uint8Array
  size: number
  at: number /* ms */
}

export interface DevicePush {
  device: string
  account: string
  push: ZernoPush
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
  stickers: Record<string /* Device id */, AutomergeUrl /* ZernoStickerList */>
  profiles: NonNullable<ZernoChannel["profiles"]>
  kinds: Record<string /* Device id */, DeviceKind>
  /** Also of those who left, ask who is a member now */
  pushes: DevicePush[]
  /** By the devices that want them */
  wanted: Record<string /* Device id */, NonNullable<ZernoIndex["wanted"]>>
  /** Those that did not open yet */
  missing: Record<string /* Device id */, AutomergeUrl /* ZernoIndex */>
}

/** Until the content of a channel is known */
export const NO_CONTENT: ChannelContent = {
  messages: {},
  files: {},
  stickers: {},
  profiles: {},
  kinds: {},
  pushes: [],
  wanted: {},
  notes: {},
  invites: {},
  missing: {},
}

export function contentOf(args: {
  channel: ZernoChannel
  shared: ZernoShared | undefined
  indexes: IndexInfo[]
  find: (url: AutomergeUrl) => ZernoIndex | undefined
}): ChannelContent {
  const { channel } = args
  let { shared } = args
  if (isOldChannel(channel)) shared = splitOldChannel(channel).shared
  const content: ChannelContent = {
    // From before the channel had indexes
    messages: { ...channel.messages },
    files: { ...channel.files },
    stickers: {},
    profiles: { ...channel.profiles },
    kinds: {},
    pushes: [],
    wanted: {},
    notes: shared?.notes ?? {},
    invites: shared?.invites ?? {},
    missing: {},
  }
  for (const { url, device, accounts } of args.indexes) {
    const index = args.find(url)
    if (!index) {
      content.missing[device] = url
      continue
    }
    if (!accounts.has(index.account)) continue
    if (index.messages) content.messages[device] = index.messages
    if (index.files) content.files[device] = index.files
    if (index.stickers) content.stickers[device] = index.stickers
    if (index.profile) content.profiles[index.account] = index.profile
    // Anyone can write anything in their own index
    if (index.kind && DEVICE_KINDS.includes(index.kind)) {
      content.kinds[device] = index.kind
    }
    if (index.wanted) content.wanted[device] = index.wanted
    if (isPush(index.push)) {
      content.pushes.push({ device, account: index.account, push: index.push })
    }
  }
  return content
}

/** Nobody can write in the others */
function upgraded(channel: ZernoChannel): CurrentChannel {
  if (isOldChannel(channel)) throw new Error("This channel is not upgraded yet")
  return channel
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
    if (isOldChannel(channel)) return []
    const { group, directory, shared } = channel
    const writers = await this.zerno.groups.holders({
      group,
      power: Power.edit(),
      through: directory,
    })
    const indexes = new Map<string /* Device id */, IndexInfo>()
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
    const { documents } = this.zerno
    const doc = channel.fullDoc()
    let shared: ZernoShared | undefined
    if (!isOldChannel(doc)) {
      shared = documents.get<ZernoShared>(doc.shared)?.fullDoc()
    }
    return contentOf({
      channel: doc,
      shared,
      indexes: await this.indexes(doc),
      find: (url) => documents.get<ZernoIndex>(url)?.fullDoc(),
    })
  }

  async shared(
    channel: DocHandle<ZernoChannel>
  ): Promise<DocHandle<ZernoShared>> {
    const { shared } = upgraded(channel.fullDoc())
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
    const { directory, previous } = upgraded(channel.fullDoc())
    const device = this.zerno.identity.id

    await this.zerno.groups.known(directory)
    const indexes = await this.indexes(channel.fullDoc())
    const known = indexes.find((index) => index.device === device)
    if (known) return await this.zerno.documents.find<ZernoIndex>(known.url)

    // What this device wrote after the channel was upgraded, before it knew
    let old = channel
    if (previous) {
      old = await this.zerno.documents.find<ZernoChannel>(previous)
    }
    const before = old.fullDoc()
    const messages = before.messages[device]
    const files = before.files?.[device]
    const initial: ZernoIndex = { account }
    if (messages) initial.messages = messages
    if (files) initial.files = files
    return await this.zerno.documents.create(initial, {
      group: directory,
      power: Power.read(),
    })
  }
}
