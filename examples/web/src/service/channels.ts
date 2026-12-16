import type { AutomergeUrl, DocHandle } from "zerno-core"
import { ImmutableString } from "@automerge/automerge"
import { Power, toHex } from "zerno-core"
import type { Zerno } from "zerno-core"

import type { FileService, ZernoFile } from "./files.js"
import { PAGE_SIZE, type ZernoMessageList } from "./messages.js"

export interface ZernoChannel {
  name: string
  group: string /* GroupId */
  owner: string /* Account id */
  messages: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoMessageList */
  >
  invites?: Record<string /* Invite identity */, ZernoInvite>
  files?: Record<
    string /* Device Identifier */,
    AutomergeUrl /* ZernoFileList */
  >
  profiles?: Record<string /* Account id */, AutomergeUrl /* ZernoProfile */>
  // Replaced when someone is removed, so they stop hearing it
  typing?: string /* Signal address */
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
  public readonly files: FileService

  constructor(zerno: Zerno, files: FileService) {
    this.zerno = zerno
    this.files = files
  }

  async find(
    channelId: AutomergeUrl,
    timeout: number = 60_000 /* ms */
  ): Promise<DocHandle<ZernoChannel>> {
    // documents.find retries internally while the document is unavailable
    // (e.g. keyhive capability grants still in flight).
    return await this.zerno.documents.find<ZernoChannel>(channelId, {
      signal: AbortSignal.timeout(timeout),
    })
  }

  /** This device's newest message list in `channel`, created on first use */
  private async myMessageList(
    channel: DocHandle<ZernoChannel>,
    author: string
  ): Promise<DocHandle<ZernoMessageList>> {
    const device = this.zerno.identity.id("string")

    const messageListId = channel.fullDoc().messages[device]
    if (messageListId) {
      return await this.zerno.documents.find<ZernoMessageList>(messageListId)
    }
    return await this.startMessageList(channel, {
      author,
      messages: [],
      reactions: {},
      clock: 0,
    })
  }

  private async startMessageList(
    channel: DocHandle<ZernoChannel>,
    initial: ZernoMessageList
  ): Promise<DocHandle<ZernoMessageList>> {
    const messageList =
      await this.zerno.documents.create<ZernoMessageList>(initial)

    // Members of the group get power over the new message list, including
    // the ones that join later
    await this.zerno.groups.addDocument({
      group: channel.fullDoc().group,
      id: messageList.url,
      power: Power.read(),
    })

    const device = this.zerno.identity.id("string")
    await channel.change((d) => (d.messages[device] = messageList.url))
    return messageList
  }

  async sendMessage(args: {
    channel: DocHandle<ZernoChannel>
    author: string
    content: string
    replyTo?: string
    files?: ZernoFile[]
    after: number
  }) {
    let messageList = await this.myMessageList(args.channel, args.author)

    if (messageList.fullDoc().messages.length >= PAGE_SIZE) {
      const reactions: ZernoMessageList["reactions"] = {}
      for (const [id, emoji] of Object.entries(
        messageList.fullDoc().reactions
      )) {
        reactions[id] = [...emoji]
      }
      messageList = await this.startMessageList(args.channel, {
        author: args.author,
        messages: [],
        reactions,
        clock: messageList.fullDoc().clock,
        previous: messageList.url,
      })
    }

    const clock = Math.max(args.after, messageList.fullDoc().clock) + 1
    await messageList.change((d) => {
      d.clock = clock
      d.messages.push({
        id: crypto.randomUUID(), // TODO
        author: args.author,
        content: new ImmutableString(args.content),
        clock,
        createdAt: Date.now(),
        ...(args.replyTo && { replyTo: args.replyTo }),
        ...(args.files?.length && { files: args.files }),
      })
    })
  }

  /** Adds your `emoji` to message `id`, or takes it back from all your devices */
  async toggleReaction(args: {
    channel: DocHandle<ZernoChannel>
    id: string
    emoji: string
    author: string
  }) {
    const account = await this.zerno.accounts.find(args.author)
    const mine: DocHandle<ZernoMessageList>[] = []
    for (const device of await this.zerno.accounts.devices(account)) {
      const url = args.channel.fullDoc().messages[toHex(device.toBytes())]
      if (url) mine.push(await this.zerno.documents.find<ZernoMessageList>(url))
    }

    const isReacted = mine.some((list) =>
      list.fullDoc().reactions[args.id]?.includes(args.emoji)
    )
    if (isReacted) {
      for (const list of mine) {
        await list.change((d) => {
          const emojis = d.reactions[args.id]
          if (!emojis) return
          const index = emojis.indexOf(args.emoji)
          if (index !== -1) emojis.splice(index, 1)
          if (emojis.length === 0) delete d.reactions[args.id]
        })
      }
    } else {
      const list = await this.myMessageList(args.channel, args.author)
      await list.change((d) => {
        // Read back after assigning: the assigned [] is not the document's list
        d.reactions[args.id] ??= []
        d.reactions[args.id].push(args.emoji)
      })
    }
  }

  async editMessage(args: {
    messageList: AutomergeUrl
    id: string
    content: string
  }) {
    const messageList = await this.zerno.documents.find<ZernoMessageList>(
      args.messageList
    )
    await messageList.change((d) => {
      const message = d.messages.find((message) => message.id === args.id)
      if (!message) throw new Error("Message not found")
      const content = args.content.trim()
      if (message.content.val === content) return
      message.content = new ImmutableString(content)
      message.editedAt = Date.now()
    })
  }

  async deleteMessage(args: { messageList: AutomergeUrl; id: string }) {
    const messageList = await this.zerno.documents.find<ZernoMessageList>(
      args.messageList
    )
    const files =
      messageList.fullDoc().messages.find((message) => message.id === args.id)
        ?.files ?? []
    await messageList.change((d) => {
      const index = d.messages.findIndex((message) => message.id === args.id)
      if (index === -1) throw new Error("Message not found")
      d.messages.splice(index, 1)
    })

    for (const file of files) await this.files.delete(file)
  }
}
