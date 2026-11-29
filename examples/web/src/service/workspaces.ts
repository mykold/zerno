import type { AutomergeUrl, DocHandle } from "@automerge/automerge-repo"
import { Power } from "zerno-core"
import type { ContactCard, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { PhonebookService } from "./phonebook.js"

export interface ZernoWorkspace {
  // TODO: Consider replacing with a map-based set (`Record<AutomergeUrl, true>`) for O(1) lookups
  channels: AutomergeUrl[]
  contacts?: Record<string /* Identifier */, ZernoContact> // Missing in old workspaces
  /**
   * Per channel, per author: `createdAt` of their newest message you read.
   * Per author because only one author's timestamps share a clock
   */
  readUntil?: Record<AutomergeUrl, Record<string /* Identifier */, number>> // Missing in old workspaces
}

// What you know about someone, only you see it
export interface ZernoContact {
  name?: string
  note?: string
}

export class WorkspaceService {
  private readonly zerno: Zerno
  private readonly phonebooks: PhonebookService

  constructor(zerno: Zerno, phonebooks: PhonebookService) {
    this.zerno = zerno
    this.phonebooks = phonebooks
  }

  async openChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channel: DocHandle<ZernoChannel>
  }): Promise<void> {
    if (args.workspace.doc().channels.some((c) => c === args.channel.url)) {
      throw new Error("Channel already opened in your workspace")
    }
    args.workspace.change((d) => d.channels.push(args.channel.url))
  }

  /** Empty fields are removed, and so is a contact left with none */
  editContact(args: {
    workspace: DocHandle<ZernoWorkspace>
    id: string
    contact: ZernoContact
  }): void {
    const { name, note } = args.contact
    args.workspace.change((d) => {
      d.contacts ??= {}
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
    const read = args.workspace.doc().readUntil?.[args.channelUrl] ?? {}
    const newer = Object.entries(args.until).filter(
      ([author, until]) => until > (read[author] ?? 0)
    )
    if (newer.length === 0) return

    args.workspace.change((d) => {
      d.readUntil ??= {}
      d.readUntil[args.channelUrl] ??= {}
      const channel = d.readUntil[args.channelUrl]
      for (const [author, until] of newer) channel[author] = until
    })
  }

  async create(): Promise<DocHandle<ZernoWorkspace>> {
    return await this.zerno.documents.create<ZernoWorkspace>({
      channels: [],
      contacts: {},
      readUntil: {},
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
    // Create phonebook
    const phonebook = await this.phonebooks.create()

    // Add current user contact card to the phonebook
    const contactCard = this.zerno.identity.contactCard()
    await this.phonebooks.add({
      phonebookId: phonebook.url,
      contactCard,
    })

    // Create the group and join it as admin, so the creator can manage it
    // the same way as the other admins and shows up in the member list
    const group = await this.zerno.groups.create()
    await this.zerno.groups.grant({
      group,
      contactCard,
      power: Power.admin(),
    })

    // Grant the group power over the phonebook, so every current and future
    // member of the group can resolve contact cards (and add their own)
    await this.zerno.groups.addDocument({
      group,
      id: phonebook.url,
      power: Power.edit(),
    })

    // Create the channel document
    const channel = await this.zerno.documents.create<ZernoChannel>({
      name: args.name,
      groupUrl: group.url,
      phonebookId: phonebook.url,
      messages: {},
    })

    // Grant the group power over the channel document
    await this.zerno.groups.addDocument({
      group,
      id: channel.url,
      power: Power.edit(),
    })

    // Flush capability grants immediately so peers get decryption keys ASAP.
    this.zerno.syncKeyhive()

    // Add the channel to the workspace
    args.workspace.change((d) => d.channels.push(channel.url))

    return channel
  }

  async editChannel(args: { channel: DocHandle<ZernoChannel>; name: string }) {
    if (!args.name.trim()) throw new Error("Channel name cannot be empty")
    if (args.channel.doc().name === args.name) return
    args.channel.change((d) => (d.name = args.name))
  }

  async closeChannel(args: {
    workspace: DocHandle<ZernoWorkspace>
    channelId: AutomergeUrl
  }): Promise<void> {
    // Remove the channel from the workspace
    args.workspace.change((d) => {
      const index = d.channels.indexOf(args.channelId)
      if (index !== -1) d.channels.splice(index, 1)
    })
  }

  async grantChannel(args: {
    channel: DocHandle<ZernoChannel>
    contactCard: ContactCard
    power: Power
  }) {
    const phonebookId = args.channel.doc().phonebookId
    await this.phonebooks.add({
      phonebookId,
      contactCard: args.contactCard,
    })

    // Membership in the group grants power over all of the channel's
    // documents, including the ones created later
    const group = await this.zerno.groups.find(args.channel.doc().groupUrl)
    await this.zerno.groups.grant({
      group,
      contactCard: args.contactCard,
      power: args.power,
    })

    // Flush capability grants immediately so peers get decryption keys ASAP.
    this.zerno.syncKeyhive()
  }
}
