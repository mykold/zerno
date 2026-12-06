import type { AutomergeUrl, DocHandle } from "@automerge/automerge-repo"
import { ImmutableString } from "@automerge/automerge-repo"
import { Power } from "zerno-core"
import type { Zerno } from "zerno-core"

import type { ZernoMessageList } from "./messages.js"

export interface ZernoChannel {
  name: string
  groupUrl: AutomergeUrl /* Group */
  phonebookId: AutomergeUrl
  messages: Record<string /* Identifier */, AutomergeUrl /* ZernoMessageList */>
}

export class ChannelService {
  private readonly zerno: Zerno

  constructor(zerno: Zerno) {
    this.zerno = zerno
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

  /** Your message list in `channel`, created on first use */
  private async myMessageList(
    channel: DocHandle<ZernoChannel>
  ): Promise<DocHandle<ZernoMessageList>> {
    const author = this.zerno.identity.id("string")

    const messageListId = channel.doc().messages[author]
    if (messageListId) {
      return await this.zerno.documents.find<ZernoMessageList>(messageListId)
    }

    const messageList = await this.zerno.documents.create<ZernoMessageList>({
      messages: [],
      reactions: {},
    })

    // Members of the group get power over the new message list, including
    // the ones that join later
    const group = await this.zerno.groups.find(channel.doc().groupUrl)
    await this.zerno.groups.addDocument({
      group,
      id: messageList.url,
      power: Power.read(),
    })

    channel.change((d) => (d.messages[author] = messageList.url))
    return messageList
  }

  async sendMessage(args: {
    channel: DocHandle<ZernoChannel>
    content: string
    replyTo?: string
    after: number
  }) {
    const messageList = await this.myMessageList(args.channel)
    const mine = messageList.doc().messages.at(-1)?.clock ?? 0

    messageList.change((d) =>
      d.messages.push({
        id: crypto.randomUUID(), // TODO
        author: this.zerno.identity.id("string"),
        content: new ImmutableString(args.content),
        clock: Math.max(args.after, mine) + 1,
        createdAt: Date.now(),
        ...(args.replyTo && { replyTo: args.replyTo }),
      })
    )

    // Flush capability grants immediately so peers get decryption keys ASAP.
    this.zerno.syncKeyhive()
  }

  /** Adds your `emoji` to message `id`, or takes it back */
  async toggleReaction(args: {
    channel: DocHandle<ZernoChannel>
    id: string
    emoji: string
  }) {
    const messageList = await this.myMessageList(args.channel)

    messageList.change((d) => {
      // Read back after assigning: the assigned [] is not the document's list
      d.reactions[args.id] ??= []
      const mine = d.reactions[args.id]
      const index = mine.indexOf(args.emoji)
      if (index === -1) mine.push(args.emoji)
      else mine.splice(index, 1)
      if (mine.length === 0) delete d.reactions[args.id]
    })

    this.zerno.syncKeyhive()
  }

  editMessage(args: {
    messageList: DocHandle<ZernoMessageList>
    id: string
    content: string
  }): void {
    args.messageList.change((d) => {
      const message = d.messages.find((message) => message.id === args.id)
      if (!message) throw new Error("Message not found")
      const content = args.content.trim()
      if (message.content.val === content) return
      message.content = new ImmutableString(content)
      message.editedAt = Date.now()
    })
  }

  deleteMessage(args: {
    messageList: DocHandle<ZernoMessageList>
    id: string
  }): void {
    args.messageList.change((d) => {
      const index = d.messages.findIndex((message) => message.id === args.id)
      if (index === -1) throw new Error("Message not found")
      d.messages.splice(index, 1)
    })
  }
}
