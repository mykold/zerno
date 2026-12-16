import type { AutomergeUrl, DocHandle, NetworkAdapter } from "zerno-core"
import { Power, accountId, decodeContactCard, toHex } from "zerno-core"
import type { Account, Zerno } from "zerno-core"

import type { ZernoChannel, ZernoLive } from "./channels.js"
import { DraftService, type ZernoDraft } from "./drafts.js"
import {
  DEFAULT_PRIVACY,
  type ProfileService,
  type ZernoAvatar,
  type ZernoPrivacy,
} from "./profiles.js"
import { inviteLink, type InviteLink } from "../lib/invite-link.js"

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
  // Links of invites this account created that nobody has used yet
  invites?: Record<string /* Invite identity */, string /* link */>
  profile?: AutomergeUrl /* ZernoProfile */
  privacy?: ZernoPrivacy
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

export class WorkspaceService {
  private readonly zerno: Zerno
  private readonly profiles: ProfileService
  public readonly drafts = new DraftService()

  constructor(zerno: Zerno, profiles: ProfileService) {
    this.zerno = zerno
    this.profiles = profiles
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
    const workspace = await this.zerno.documents.create<ZernoWorkspace>({
      account: accountId(account),
      channels: [],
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

  /** For an account made before there were profiles */
  async addDefaults(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const profile = await this.profiles.create({
      account: workspace.fullDoc().account,
    })
    await workspace.change((d) => {
      d.profile = profile.url
      d.privacy ??= { ...DEFAULT_PRIVACY }
    })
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
      notes: {},
      typing: this.zerno.signals.address(),
      live: this.newLive(),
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

  /** They stop getting new content; what they already synced stays with them */
  async removeMember(args: {
    channel: DocHandle<ZernoChannel>
    member: string /* Account id */
  }) {
    await this.zerno.groups.revoke({
      group: args.channel.fullDoc().group,
      member: args.member,
    })
    const typing = this.zerno.signals.address()
    const live = this.newLive()
    await args.channel.change((d) => {
      d.typing = typing
      d.live = live
    })
  }

  private newLive(): ZernoLive {
    const { signals } = this.zerno
    return { address: signals.address(), key: signals.key() }
  }

  /** A grant never lowers a power, so the member is revoked and granted again */
  async changeMemberPower(args: {
    channel: DocHandle<ZernoChannel>
    member: string /* Account id */
    power: Power
  }) {
    await this.removeMember(args)
    await this.grantChannel({
      channel: args.channel,
      member: { account: args.member },
      power: args.power,
    })
  }

  /** A link that lets one person join the channel */
  async createInvite(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
    power: string
    note?: string
    expires?: number /* ms */
  }): Promise<string /* Invite identity */> {
    const { group, name } = args.channel.fullDoc()
    const note = args.note?.trim()
    const invite = await this.zerno.invites.create({
      group,
      power: Power.fromString(args.power),
    })
    const link = inviteLink({
      channel: args.channel.url,
      group,
      power: args.power,
      secret: invite.secret,
      name,
      expires: args.expires,
    })
    await args.workspace.change((d) => {
      d.invites ??= {}
      d.invites[invite.id] = link
    })
    await args.channel.change((d) => {
      d.invites ??= {}
      d.invites[invite.id] = {
        power: args.power,
        created: Date.now(),
        creator: args.workspace.fullDoc().account,
        ...(note && { note }),
        ...(args.expires && { expires: args.expires }),
      }
    })
    return invite.id
  }

  async editInviteNote(args: {
    channel: DocHandle<ZernoChannel>
    id: string
    note: string
  }): Promise<void> {
    const note = args.note.trim()
    await args.channel.change((d) => {
      const invite = d.invites![args.id]!
      if (note) invite.note = note
      else delete invite.note
    })
  }

  async revokeInvite(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
    id: string
  }): Promise<void> {
    // A used or expired invite is revoked already, so this only removes it
    // from the list
    const { group } = args.channel.fullDoc()
    const members = await this.zerno.groups.members(group)
    if (members.some((member) => toHex(member.id.toBytes()) === args.id)) {
      await this.zerno.groups.revoke({ group, member: args.id })
    }
    await args.channel.change((d) => delete d.invites?.[args.id])
    await args.workspace.change((d) => delete d.invites?.[args.id])
  }

  /**
   * Revokes the invites this account created that were used or expired: a
   * used invite cannot let anyone else in
   */
  async settleInvites(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    const { group, invites } = args.channel.fullDoc()
    const links = args.workspace.fullDoc().invites ?? {}
    for (const [id, invite] of Object.entries(invites ?? {})) {
      // Only the creator has the link, and loses it once it is settled
      if (!links[id]) continue
      const joined = await this.zerno.invites.joinedBy({ group, id })
      if (!joined && (!invite.expires || invite.expires > Date.now())) continue
      await this.zerno.groups.revoke({ group, member: id })
      if (joined) {
        await args.channel.change((d) => (d.invites![id]!.joined = joined))
      }
      await args.workspace.change((d) => delete d.invites?.[id])
    }
  }

  /** Joins the channel of an opened invite link and adds it to the workspace */
  async joinChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    invite: InviteLink
    network: NetworkAdapter[]
    relays: Uint8Array[]
    signal: AbortSignal
  }): Promise<"joined" | "member"> {
    const account = await this.zerno.accounts.find(
      args.workspace.fullDoc().account
    )
    const members = await this.zerno.groups.members(args.invite.group)
    const isMember = members.some(
      (member) => member.id.toString() === account.id.toString()
    )
    if (isMember) {
      await this.addChannel(args.workspace, args.invite.channel)
      return "member"
    }
    await this.zerno.invites.redeem({
      group: args.invite.group,
      secret: args.invite.secret,
      account,
      network: args.network,
      relays: args.relays,
      signal: args.signal,
    })
    await this.addChannel(args.workspace, args.invite.channel)
    return "joined"
  }

  private async addChannel(
    workspace: DocHandle<ZernoWorkspace>,
    channel: AutomergeUrl
  ): Promise<void> {
    if (workspace.fullDoc().channels.includes(channel)) return
    await workspace.change((d) => d.channels.push(channel))
  }
}
