import { Power, accountId, toHex } from "zerno-core"
import type {
  Account,
  AutomergeUrl,
  DocHandle,
  NetworkAdapter,
  Versioned,
  VersionedDocuments,
  Zerno,
} from "zerno-core"

import type { ContentService, ZernoShared } from "./contents.js"
import type { ZernoNoteInfo } from "./notes.js"
import { addChannel, type ZernoWorkspace } from "./workspaces.js"
import { inviteLink, type InviteLink } from "../lib/invite-link.js"

/**
 * Only admins write it. What members write is in their own indexes and in
 * `shared`
 */
export interface ZernoChannel extends Versioned {
  name: string
  icon?: string /* Name of a lucide icon */
  group: string /* GroupId */
  owner: string /* Account id */
  // TODO(old-channels): required once every channel has version 2
  directory?: string /* GroupId, its documents are the indexes */
  shared?: AutomergeUrl /* ZernoShared */
  // Replaced when someone is removed, so they stop hearing them
  typing?: string /* Signal address */
  live?: ZernoLive

  previous?: AutomergeUrl /* ZernoChannel this one replaced */
  // Nobody writes these since version 2: they keep what was in the channel
  // before, also of those who left or have not opened the app since
  messages: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoMessageList */
  >
  files?: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoFileList */
  >
  profiles?: Record<string /* Account id */, AutomergeUrl /* ZernoProfile */>
  // TODO(old-channels): version 2 has them in `shared`
  notes?: Record<AutomergeUrl /* ZernoNote */, ZernoNoteInfo>
  invites?: Record<string /* Invite identity */, ZernoInvite>
}

/** A copy that can be put into another document */
function plain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** Where members tell each other what they are typing in the notes */
export interface ZernoLive {
  address: string /* Signal address */
  key: string /* The relay hears the signals, but does not have it */
}

// Every member sees this, so the link itself is only in the creator's workspace
export interface ZernoInvite {
  power: string
  created: number /* ms */
  creator: string /* Account id */
  joined?: string /* Account id */
  note?: string
  expires?: number /* ms */
}

export class ChannelService {
  private readonly zerno: Zerno
  private readonly contents: ContentService
  readonly documents: VersionedDocuments<ZernoChannel>
  private creatingSaved?: Promise<DocHandle<ZernoChannel>>

  constructor(zerno: Zerno, contents: ContentService) {
    this.zerno = zerno
    this.contents = contents
    this.documents = zerno.documents.versioned<ZernoChannel>({
      version: 2,
      migrations: {
        2: { replace: (channel) => this.split(channel) },
      },
      canReplace: (channel, next) => this.canReplace(channel, next),
    })
  }

  // TODO(old-channels)
  /** Everyone who can write could change all of a channel of version 1 */
  private async split(
    channel: DocHandle<ZernoChannel>
  ): Promise<DocHandle<ZernoChannel>> {
    const old = plain(channel.fullDoc())
    const { name, icon, group, owner, messages, files, profiles } = old
    const { notes = {}, invites = {} } = old
    return await this.build(
      {
        name,
        ...(icon && { icon }),
        group,
        owner,
        previous: channel.url,
        messages,
        ...(files && { files }),
        ...(profiles && { profiles }),
      },
      { notes, invites }
    )
  }

  private async canReplace(
    channel: DocHandle<ZernoChannel>,
    next: DocHandle<ZernoChannel>
  ): Promise<boolean> {
    const { group } = channel.fullDoc()
    if (next.fullDoc().group !== group) return false
    const maker = await this.zerno.accounts.creator({
      id: next.url,
      accounts: [],
    })
    const admins = await this.zerno.groups.holders({
      group,
      power: Power.admin(),
    })
    return !!maker && admins.has(maker.device)
  }

  /** Whether this account administers the channel */
  private async isAdmin(channel: ZernoChannel, account: string) {
    for (const member of await this.zerno.groups.members(channel.group)) {
      if (toHex(member.id.toBytes()) !== account) continue
      return member.power.atLeast(Power.admin())
    }
    return false
  }

  /** The channel that is used now instead of this one, or this one */
  async findCurrent(url: AutomergeUrl): Promise<DocHandle<ZernoChannel>> {
    const channel = await this.find(url)
    const { previous } = channel.fullDoc()
    if (!previous) return channel
    const chosen = await this.find(previous)
    return this.isCurrent(chosen.fullDoc()) ? chosen : channel
  }

  /**
   * Upgrades the channel if this account may, and returns the one in use now:
   * someone else may have done it
   */
  async migrate(
    url: AutomergeUrl,
    account: string
  ): Promise<DocHandle<ZernoChannel>> {
    const channel = await this.find(url)
    if (this.documents.status(channel.fullDoc()) !== "old") return channel
    if (!(await this.isAdmin(channel.fullDoc(), account))) return channel
    return await this.documents.migrate(channel)
  }

  /** Whether this build can write in it. It can read older ones too */
  isCurrent(channel: ZernoChannel): boolean {
    return this.documents.status(channel) === "current"
  }

  async find(
    channelId: AutomergeUrl,
    timeout: number = 60_000 /* ms */
  ): Promise<DocHandle<ZernoChannel>> {
    // documents.find retries internally while the document is unavailable
    // (e.g. keyhive capability grants still in flight).
    return await this.documents.find(channelId, {
      signal: AbortSignal.timeout(timeout),
    })
  }

  async create(args: {
    workspace: DocHandle<ZernoWorkspace>
    name: string
    icon?: string
  }): Promise<DocHandle<ZernoChannel>> {
    const owner = args.workspace.fullDoc().account
    const account = await this.zerno.accounts.find(owner)

    // Every device of the account administers the group
    const group = await this.zerno.groups.create({ admin: account })

    const channel = await this.build(
      {
        name: args.name,
        ...(args.icon && { icon: args.icon }),
        group,
        owner,
        messages: {},
      },
      { notes: {}, invites: {} }
    )
    await args.workspace.change((d) => addChannel(d, channel.url))
    return channel
  }

  /** The documents of a channel, with the powers its members get */
  private async build(
    about: ZernoChannel,
    content: ZernoShared
  ): Promise<DocHandle<ZernoChannel>> {
    const { group } = about
    const { groups, documents, power } = this.zerno
    const owner = await this.zerno.accounts.find(about.owner)

    const directory = await groups.create({ admin: owner })
    await groups.addGroup({
      group: directory,
      member: group,
      power: Power.read(),
    })
    const shared = await documents.create<ZernoShared>(content)
    await groups.addDocument({ group, id: shared.url, power: Power.edit() })
    // Keyhive tells nobody about a group without documents, and a member could
    // not add an index to it
    await groups.addDocument({
      group: directory,
      id: shared.url,
      power: Power.read(),
    })

    const channel = await this.documents.create({
      ...about,
      directory,
      shared: shared.url,
      typing: this.zerno.signals.address(),
      live: this.newLive(),
    })
    await groups.addDocument({ group, id: channel.url, power: Power.read() })
    for (const member of await groups.members(group)) {
      if (!member.power.atLeast(Power.admin())) continue
      await power.grant({
        id: channel.url,
        member: await this.zerno.accounts.find(member.id),
        power: Power.admin(),
      })
    }
    return channel
  }

  /** The channel for what you save, created with the first message */
  async saved(
    workspace: DocHandle<ZernoWorkspace>
  ): Promise<DocHandle<ZernoChannel>> {
    const { saved, channels } = workspace.fullDoc()
    if (saved && channels.includes(saved)) {
      const channel = await this.find(saved)
      if (!this.isCurrent(channel.fullDoc())) {
        throw new Error("This channel is not upgraded yet")
      }
      return channel
    }

    // Two saved at once go to the same one
    this.creatingSaved ??= this.createSaved(workspace).finally(() => {
      this.creatingSaved = undefined
    })
    return await this.creatingSaved
  }

  private async createSaved(workspace: DocHandle<ZernoWorkspace>) {
    const channel = await this.create({
      workspace,
      name: "Saved",
      icon: "bookmark",
    })
    await workspace.change((d) => {
      d.saved = channel.url
    })
    return channel
  }

  async edit(args: {
    channel: DocHandle<ZernoChannel>
    name: string
    icon: string | undefined
  }) {
    if (!args.name.trim()) throw new Error("Channel name cannot be empty")
    // Only what is new, or it would undo what someone else changes meanwhile
    const { name, icon } = args.channel.fullDoc()
    if (name === args.name && icon === args.icon) return
    await args.channel.change((d) => {
      if (name !== args.name) d.name = args.name
      if (icon === args.icon) return
      if (args.icon) d.icon = args.icon
      else delete d.icon
    })
  }

  async addMember(args: {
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
    if (args.power.atLeast(Power.admin())) {
      await this.addAdmin(args.channel, accountId(account))
    }
  }

  /** The group only gives power to read the channel document */
  private async addAdmin(channel: DocHandle<ZernoChannel>, account: string) {
    await this.zerno.power.grant({
      id: channel.url,
      member: await this.zerno.accounts.find(account),
      power: Power.admin(),
    })
  }

  /** They stop getting new content; what they already synced stays with them */
  async removeMember(args: {
    channel: DocHandle<ZernoChannel>
    member: string /* Account id */
  }) {
    const wasAdmin = await this.isAdmin(args.channel.fullDoc(), args.member)
    await this.zerno.groups.revoke({
      group: args.channel.fullDoc().group,
      member: args.member,
    })
    if (wasAdmin) {
      await this.zerno.power.revoke({
        id: args.channel.url,
        member: args.member,
      })
    }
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
    await this.addMember({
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
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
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
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => {
      const invite = d.invites[args.id]!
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
    const shared = await this.contents.shared(args.channel)
    await shared.change((d) => delete d.invites[args.id])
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
    if (!this.isCurrent(args.channel.fullDoc())) return
    const { group } = args.channel.fullDoc()
    const shared = await this.contents.shared(args.channel)
    const { invites } = shared.fullDoc()
    const links = args.workspace.fullDoc().invites ?? {}
    for (const [id, invite] of Object.entries(invites)) {
      // Only the creator has the link, and loses it once it is settled
      if (!links[id]) continue
      const joined = await this.zerno.invites.joinedBy({ group, id })
      if (!joined && (!invite.expires || invite.expires > Date.now())) continue
      await this.zerno.groups.revoke({ group, member: id })
      if (joined) {
        if (invite.power === "admin") await this.addAdmin(args.channel, joined)
        await shared.change((d) => (d.invites[id]!.joined = joined))
      }
      await args.workspace.change((d) => delete d.invites?.[id])
    }
  }

  /** Joins the channel of an opened invite link and adds it to the workspace */
  async join(args: {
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
    await workspace.change((d) => addChannel(d, channel))
  }
}
