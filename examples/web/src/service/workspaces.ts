import { Power } from "zerno-core"
import type {
  GroupDocument,
  AutomergeUrl,
  DocHandle,
  Versioned,
  VersionedDocuments,
  Zerno,
} from "zerno-core"

import type { ZernoChannelList } from "./channel-list.js"
import type { ZernoInviteLinks } from "./channels.js"
import type { ZernoDrafts } from "./drafts.js"
import type { ZernoReadNotes } from "./notes.js"
import {
  DEFAULT_PRIVACY,
  type ProfileService,
  type ZernoAvatar,
  type ZernoOwnProfile,
  type ZernoPrivacy,
} from "./profiles.js"
import type { ZernoMyStickers } from "./stickers.js"

const RECENT_EMOJI_MAX = 16

/**
 * What an account keeps for itself, the same on all its devices. Every part is
 * described and changed by its own service, this one has the rest.
 */
export interface ZernoWorkspace
  extends
    Versioned,
    ZernoChannelList,
    ZernoDrafts,
    ZernoInviteLinks,
    ZernoReadNotes,
    ZernoOwnProfile,
    ZernoMyStickers {
  account: string /* Account id */
  devices: Record<string /* Device id */, ZernoDevice>
  contacts: Record<string /* Account id */, ZernoContact>
  recentEmoji: string[]
}

export interface ZernoDevice {
  kind: "phone" | "tablet" | "desktop"
  name: string
  /** Missing if another device named it before it opened Zerno */
  added?: number /* ms */
  /** Last online, exact to a day: more often only makes the document grow */
  seen?: number /* ms */
}

// What you know about someone, only you see it
export interface ZernoContact {
  name?: string
  note?: string
}

// TODO(old-accounts)
/** What an account from before version 4 calls the links in it */
interface OldLinks {
  channels?: AutomergeUrl[]
  saved?: AutomergeUrl
  profile?: AutomergeUrl
}

// TODO(old-accounts)
function renameLinks(d: ZernoWorkspace & OldLinks): void {
  d.channelUrls = [...d.channels!]
  if (d.saved) d.savedUrl = d.saved
  d.profileUrl = d.profile!
  delete d.channels
  delete d.saved
  delete d.profile
}

// TODO(old-accounts)
/** Fields that came one by one, so an older account can be without any of them */
function addMissing(d: ZernoWorkspace): void {
  d.order ??= {}
  d.invites ??= {}
  d.audience ??= {}
  d.recentEmoji ??= []
}

export class WorkspaceService {
  private readonly zerno: Zerno
  private readonly profiles: ProfileService
  readonly documents: VersionedDocuments<ZernoWorkspace>

  constructor(zerno: Zerno, profiles: ProfileService) {
    this.zerno = zerno
    this.profiles = profiles
    this.documents = zerno.documents.versioned<ZernoWorkspace>({
      version: 4,
      migrations: {
        2: { edit: (workspace) => this.addProfile(workspace) },
        3: { edit: async () => addMissing },
        4: { edit: async () => renameLinks },
      },
    })
  }

  // TODO(old-accounts): accounts from before 2026-12-16 have neither
  private async addProfile(workspace: DocHandle<ZernoWorkspace>) {
    const { account, profile }: ZernoWorkspace & OldLinks = workspace.fullDoc()
    const url = profile ?? (await this.profiles.create({ account })).url
    return (d: ZernoWorkspace & OldLinks) => {
      d.profile ??= url
      d.privacy ??= { ...DEFAULT_PRIVACY }
    }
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
      const contact: ZernoContact = {}
      if (name) contact.name = name
      if (note) contact.note = note
      d.contacts[args.id] = contact
    })
  }

  async create(args: {
    privacy: ZernoPrivacy
    name?: string
    avatar?: ZernoAvatar
  }): Promise<DocHandle<ZernoWorkspace>> {
    const account = await this.zerno.accounts.create()
    const profile = await this.profiles.create({
      account,
      name: args.name,
      avatar: args.avatar,
    })
    const workspace = await this.documents.create({
      account,
      channelUrls: [],
      order: {},
      contacts: {},
      devices: {},
      lastRead: {},
      drafts: {},
      recentEmoji: [],
      invites: {},
      audience: {},
      profileUrl: profile.url,
      privacy: args.privacy,
    })
    await this.zerno.power.grant({
      id: workspace.url,
      member: account,
      power: Power.edit(),
    })
    return workspace
  }

  /** Waits until another device links this one, and finds its workspace */
  async findLinked(signal: AbortSignal): Promise<AutomergeUrl> {
    const { accounts, groups, documents } = this.zerno
    const asked = new Set<AutomergeUrl>()

    const isWorkspace = async (
      account: string,
      { url, device }: GroupDocument
    ) => {
      const handle = await documents.find<Partial<ZernoWorkspace>>(url, {
        signal,
      })
      const doc = handle.fullDoc()
      if (doc.account !== account || !doc.devices) return false
      // Anyone can share a document that looks like one
      return (await accounts.owner({ device, accounts: [account] })) === account
    }

    return await new Promise((resolve, reject) => {
      // All at once: some may never come, their only device can be gone
      const look = async () => {
        for (const account of await accounts.mine()) {
          for (const document of await groups.documents(account)) {
            const { url } = document
            if (asked.has(url)) continue
            asked.add(url)
            isWorkspace(account, document).then(
              (isFound) => isFound && resolve(url),
              () => asked.delete(url)
            )
          }
        }
      }
      const unsubscribe = this.zerno.onKeyhiveChange(() => {
        look().catch(reject)
      })
      signal.addEventListener("abort", () => {
        unsubscribe()
        reject(signal.reason)
      })
      look().catch(reject)
    })
  }

  async accountCode(id: string /* Account id */): Promise<string> {
    return await this.zerno.accounts.code(id)
  }

  async linkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    code: string
  }): Promise<void> {
    const { account } = args.workspace.fullDoc()
    await this.zerno.accounts.link({ account, contactCard: args.code })
  }

  /** Not if this device was linked by it, see `accounts.canUnlink` */
  async canUnlinkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    device: string
  }): Promise<boolean> {
    const { account } = args.workspace.fullDoc()
    return await this.zerno.accounts.canUnlink({ account, device: args.device })
  }

  async unlinkDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    device: string
  }): Promise<void> {
    const { account } = args.workspace.fullDoc()
    await this.zerno.accounts.unlink({ account, device: args.device })
    await args.workspace.change((d) => delete d.devices[args.device])
    await this.profiles.moveOnline(args.workspace)
  }

  /** Notes that this device is in use, and describes it the first time */
  async markDevice(args: {
    workspace: DocHandle<ZernoWorkspace>
    kind: ZernoDevice["kind"]
    name: string
    /** Replaced by `name`, any other name was given by a person */
    oldName: string
  }): Promise<void> {
    const id = this.zerno.identity.id
    const { kind, name, oldName } = args
    const now = Date.now()
    const known = args.workspace.fullDoc().devices[id]
    if (!known) {
      await args.workspace.change((d) => {
        d.devices[id] = { kind, name, added: now, seen: now }
      })
      return
    }
    const isRenamed = known.name === oldName && name !== oldName
    const isSeenToday =
      new Date(known.seen ?? 0).toDateString() === new Date(now).toDateString()
    if (isSeenToday && !isRenamed) return
    await args.workspace.change((d) => {
      if (isRenamed) d.devices[id].name = name
      d.devices[id].seen = now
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
      if (!device) {
        d.devices[args.id] = { kind: args.kind, name }
        return
      }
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
    workspaceUrl: AutomergeUrl,
    timeout: number = 60_000 /* ms */
  ): Promise<DocHandle<ZernoWorkspace>> {
    const signal = AbortSignal.timeout(timeout)
    return await this.documents.find(workspaceUrl, { signal })
  }
}
