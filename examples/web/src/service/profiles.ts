import type { AutomergeUrl, DocHandle } from "zerno-core"
import { isSignalAddress, Power, type Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService, DeviceKind } from "./contents.js"
import { isOldChannel } from "./old-channels.js"
import type { ZernoWorkspace } from "./workspaces.js"

export const MAX_NAME_LENGTH = 32
const MAX_AVATAR_SIZE = 64 * 1024

const AVATAR_TYPES = ["image/webp", "image/jpeg", "image/png"]

/** What an account tells everyone in its channels about itself */
export interface ZernoProfile {
  name?: string
  avatar?: ZernoAvatar
  /** The start of the last hour the account was here */
  seen?: number /* ms */
  /** Where its devices signal that they are online */
  online?: string /* Signal address */
  /** Where its devices are, for the time that others see */
  zone?: string /* Europe/Kyiv */
}

export interface ZernoAvatar {
  id: string
  type: string /* MIME */
  bytes: Uint8Array
}

/** What you let others know, for all your devices */
export interface ZernoPrivacy {
  online: boolean
  typing: boolean
  seen: boolean
  /** Missing in what was made before there was one, which is off */
  zone?: boolean
  /** Whether it is a phone or a computer. Missing is off, as in `zone` */
  device?: boolean
  /** Photos and videos say where they were taken. Missing is off */
  metadata?: boolean
}

/** Your profile and who may know what about you */
export interface ZernoOwnProfile {
  profileUrl: AutomergeUrl
  privacy: ZernoPrivacy
  // Who can know where your devices signal that they are online
  audience: Record<string /* GroupId */, string[] /* Account ids */>
}

export const DEFAULT_PRIVACY: ZernoPrivacy = {
  online: true,
  typing: true,
  // Every hour of it stays: the history of a document is never deleted
  seen: false,
  device: true,
}

const HOUR = 3_600_000

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

/** One line of at most {@link MAX_NAME_LENGTH} characters */
export function cleanName(name: string): string {
  // Control characters, and those that flip the direction of the text around
  const line = name
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]+/gu, " ")
    .replace(/\p{Bidi_Control}/gu, "")
    .trim()
  let clean = ""
  let length = 0
  for (const { segment } of graphemes.segment(line.slice(0, 256))) {
    // A letter can carry any number of marks, no real one needs so many
    if (segment.length > 32) continue
    if (length === MAX_NAME_LENGTH) break
    clean += segment
    length++
  }
  return clean.trim()
}

function isAvatar(avatar: ZernoAvatar | undefined): avatar is ZernoAvatar {
  return (
    typeof avatar?.id === "string" &&
    AVATAR_TYPES.includes(avatar.type) &&
    avatar.bytes instanceof Uint8Array &&
    avatar.bytes.length <= MAX_AVATAR_SIZE
  )
}

function isZone(zone: unknown): zone is string {
  if (typeof zone !== "string") return false
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

// A changed document is a new object
const profilesRead = new WeakMap<ZernoProfile, ZernoProfile>()

/**
 * The profile as it may be shown. Anyone can change their client, so nothing
 * in someone else's profile is taken as it is.
 */
export function readProfile(profile: ZernoProfile): ZernoProfile {
  const known = profilesRead.get(profile)
  if (known) return known
  const { name, avatar, seen, online, zone } = profile
  const read: ZernoProfile = {}
  if (typeof name === "string") read.name = cleanName(name) || undefined
  if (isAvatar(avatar)) read.avatar = avatar
  if (typeof seen === "number" && seen <= Date.now()) read.seen = seen
  if (isSignalAddress(online)) read.online = online
  if (isZone(zone)) read.zone = zone
  profilesRead.set(profile, read)
  return read
}

export class ProfileService {
  private readonly zerno: Zerno
  private readonly contents: ContentService

  constructor(zerno: Zerno, contents: ContentService) {
    this.zerno = zerno
    this.contents = contents
  }

  /** Every device of the account can edit it */
  async create(args: {
    account: string /* Account id */
    name?: string
    avatar?: ZernoAvatar
  }): Promise<DocHandle<ZernoProfile>> {
    const initial: ZernoProfile = { online: this.zerno.signals.address() }
    const name = cleanName(args.name ?? "")
    if (name) initial.name = name
    if (args.avatar) initial.avatar = args.avatar
    const profile = await this.zerno.documents.create(initial)
    await this.zerno.power.grant({
      id: profile.url,
      member: args.account,
      power: Power.edit(),
    })
    return profile
  }

  /** Changes what is given; an empty name or an `undefined` avatar removes it */
  async edit(args: {
    workspace: DocHandle<ZernoWorkspace>
    name?: string
    avatar?: ZernoAvatar
  }): Promise<void> {
    const { avatar } = args
    const profile = await this.mine(args.workspace)
    await profile.change((d) => {
      if (args.name !== undefined) {
        const name = cleanName(args.name)
        if (name) d.name = name
        else delete d.name
      }
      if ("avatar" in args) {
        // Copied down to the bytes: Automerge marks what it reads from a
        // document and refuses to write it back
        if (avatar) {
          const { id, type, bytes } = avatar
          d.avatar = { id, type, bytes: bytes.slice() }
        } else {
          delete d.avatar
        }
      }
    })
  }

  /**
   * Lets everyone in the channel read your profile, later members too, and
   * tells the kind of this device if you show it. Only what writers have in a channel is shown, so nothing happens for others.
   */
  async share(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    const { profileUrl, account, privacy, devices } = args.workspace.fullDoc()
    const channel = args.channel.fullDoc()
    if (isOldChannel(channel)) return
    const { group, shared } = channel
    const canEdit = await this.zerno.power.hasAtLeast({
      id: shared,
      member: account,
      power: Power.edit(),
    })
    if (!canEdit) return
    const index = await this.contents.index(args.channel, account)
    let kind: DeviceKind | undefined
    if (privacy.device) kind = devices[this.zerno.identity.id]?.kind
    if (index.fullDoc().kind !== kind) {
      await index.change((d) => {
        if (kind) d.kind = kind
        else delete d.kind
      })
    }
    if (index.fullDoc().profile === profileUrl) return
    await this.zerno.groups.addDocument({
      group,
      id: profileUrl,
      power: Power.read(),
    })
    await index.change((d) => (d.profile = profileUrl))
  }

  /** Writes at most once an hour, every write stays in the history */
  async markSeen(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const hour = Math.floor(Date.now() / HOUR) * HOUR
    const profile = await this.mine(workspace)
    if ((profile.fullDoc().seen ?? 0) >= hour) return
    await profile.change((d) => (d.seen = hour))
  }

  /** Writes the time zone of this device when it is another one, if you show it */
  async markZone(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    let zone: string | undefined
    if (workspace.fullDoc().privacy.zone) {
      zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    }
    const profile = await this.mine(workspace)
    if (profile.fullDoc().zone === zone) return
    await profile.change((d) => {
      if (zone) d.zone = zone
      else delete d.zone
    })
  }

  async setPrivacy(args: {
    workspace: DocHandle<ZernoWorkspace>
    privacy: ZernoPrivacy
  }): Promise<void> {
    await args.workspace.change((d) => (d.privacy = { ...args.privacy }))
    await this.markZone(args.workspace)
    if (args.privacy.seen) return
    const profile = await this.mine(args.workspace)
    if (profile.fullDoc().seen === undefined) return
    await profile.change((d) => delete d.seen)
  }

  /**
   * Moves your online signal once someone no longer shares a channel with you:
   * they know the old address, and cannot read the new one
   */
  async settleAudience(args: {
    workspace: DocHandle<ZernoWorkspace>
    groups: string[] /* GroupId */
  }): Promise<void> {
    const before = args.workspace.fullDoc().audience
    const now: Record<string, string[]> = {}
    for (const group of args.groups) {
      const found = await this.zerno.groups.members(group)
      const members = found.map((member) => member.id)
      // Not synced yet
      if (members.length > 0) now[group] = members.sort()
    }

    const audience = { ...before, ...now }
    if (JSON.stringify(audience) === JSON.stringify({ ...before })) return
    const current = new Set(Object.values(audience).flat())
    const hasLeft = Object.values(before)
      .flat()
      .some((id) => !current.has(id))
    if (hasLeft) await this.moveOnline(args.workspace)
    await args.workspace.change((d) => {
      for (const [group, members] of Object.entries(now)) {
        if (d.audience[group]?.join() === members.join()) continue
        d.audience[group] = members
      }
    })
  }

  /** Whoever knew the old address stops hearing that you are online */
  async moveOnline(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const profile = await this.mine(workspace)
    const address = this.zerno.signals.address()
    await profile.change((d) => (d.online = address))
  }

  private async mine(
    workspace: DocHandle<ZernoWorkspace>
  ): Promise<DocHandle<ZernoProfile>> {
    const { profileUrl } = workspace.fullDoc()
    return await this.zerno.documents.find<ZernoProfile>(profileUrl)
  }
}
