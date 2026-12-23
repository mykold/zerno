import { ImmutableString } from "@automerge/automerge"
import { Power, toHex } from "zerno-core"
import type { AutomergeUrl, Creator, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import { isPhoto, type FileService, type ZernoFile } from "./files.js"

// Every page is a document with its own keys, and keyhive slows down with the
// square of their number; a page of 300 opens about as fast as one of 100
export const PAGE_SIZE = 300

const ACCOUNT_ID = /^[0-9a-f]{64}$/

export interface ZernoMessage {
  id: string
  content: ImmutableString
  // Any client can write any author here and in the list, so what is shown
  // comes from `withAuthor`
  author: string /* Account id */
  clock: number
  createdAt: number
  editedAt?: number
  replyTo?: string /* ZernoMessage.id, from any message list */
  files?: ZernoFile[]
  forwarded?: ZernoForwarded
}

/**
 * Where a copy of someone's message comes from. Nobody checks it, it is what
 * the one who forwarded it says
 */
export interface ZernoForwarded {
  author: string /* Account id */
  name?: string /* The author's own, for those who do not know them */
  createdAt: number
  channel: AutomergeUrl /* ZernoChannel */
  message: string /* ZernoMessage.id */
}

// Only the author writes their message list, so reactions to everyone's
// messages live in the list of whoever reacted
export interface ZernoMessageList {
  author: string /* Account id */
  messages: ZernoMessage[]
  reactions: Record<string /* ZernoMessage.id */, string[] /* emoji */>
  clock: number /* ZernoMessage.clock */
  previous?: AutomergeUrl /* ZernoMessageList */
  // Reactions stay in the page that was the newest when they were made.
  // TODO(old-pages): a page from before 2026-12-16 has a copy of all the older
  // ones instead. Nothing rewrites it, so its author's device would have to
  keepsReactions?: boolean
}

export function compareMessages(a: ZernoMessage, b: ZernoMessage): number {
  return (
    a.clock - b.clock ||
    a.author.localeCompare(b.author) ||
    a.id.localeCompare(b.id)
  )
}

/** The list with its real author, whoever it says it is from */
export function withAuthor(
  list: ZernoMessageList,
  author: string
): ZernoMessageList {
  const isTrue =
    list.author === author &&
    list.messages.every((message) => message.author === author)
  if (isTrue) return list
  const messages = list.messages.map((message) => ({ ...message, author }))
  return { ...list, author, messages }
}

/** The message as one line of text, also when it has only files */
export function messageText(message: ZernoMessage): string {
  if (message.content.val) return message.content.val
  const files = message.files ?? []
  if (files.length === 0) return ""
  if (files.every(isPhoto)) {
    return files.length === 1 ? "Photo" : `${files.length} photos`
  }
  return files.length === 1 ? files[0].name : `${files.length} files`
}

export class MessageService {
  private readonly zerno: Zerno
  private readonly files: FileService
  private readonly contents: ContentService
  private readonly queues = new Map<AutomergeUrl, Promise<unknown>>()
  private readonly creators = new Map<
    AutomergeUrl /* ZernoMessageList */,
    Creator
  >()

  constructor(zerno: Zerno, files: FileService, contents: ContentService) {
    this.zerno = zerno
    this.files = files
    this.contents = contents
  }

  /**
   * One write to this device's list in `channel` at a time: two at once would
   * both start a list, and the messages of the replaced one would be lost
   */
  private inTurn<T>(
    channel: DocHandle<ZernoChannel>,
    write: () => Promise<T>
  ): Promise<T> {
    const previous = this.queues.get(channel.url) ?? Promise.resolve()
    const result = previous.then(write)
    this.queues.set(
      channel.url,
      result.catch(() => {})
    )
    return result
  }

  /** Who wrote the list, once {@link findAuthor} has found out */
  author(url: AutomergeUrl): string | undefined {
    const creator = this.creators.get(url)
    return creator?.account ?? creator?.device
  }

  /** An account, or a device if it is of none of `accounts` */
  async findAuthor(args: {
    url: AutomergeUrl
    /** Who it can be: the one the list names and everyone you know */
    accounts: string[]
  }): Promise<string | undefined> {
    if (this.creators.get(args.url)?.account) return this.author(args.url)
    const creator = await this.zerno.accounts.creator({
      id: args.url,
      accounts: args.accounts.filter((id) => ACCOUNT_ID.test(id)),
    })
    if (creator) this.creators.set(args.url, creator)
    return this.author(args.url)
  }

  /** This device's newest message list in `channel`, created on first use */
  private async myList(
    channel: DocHandle<ZernoChannel>,
    author: string
  ): Promise<DocHandle<ZernoMessageList>> {
    const index = await this.contents.index(channel, author)
    const { messages } = index.fullDoc()
    if (messages) {
      return await this.zerno.documents.find<ZernoMessageList>(messages)
    }
    return await this.startList(channel, {
      author,
      messages: [],
      reactions: {},
      keepsReactions: true,
      clock: 0,
    })
  }

  /**
   * The pages that can have a reaction to a message, from the newest one of a
   * device: a page started after it was seen has only messages with a later
   * clock
   */
  private async pagesSince(
    newest: AutomergeUrl | undefined,
    clock: number
  ): Promise<DocHandle<ZernoMessageList>[]> {
    const pages: DocHandle<ZernoMessageList>[] = []
    let url = newest
    while (url) {
      const page: DocHandle<ZernoMessageList> =
        await this.zerno.documents.find<ZernoMessageList>(url)
      pages.push(page)
      const { keepsReactions, messages, previous } = page.fullDoc()
      if (!keepsReactions) break // TODO(old-pages)
      if (messages.some((message) => message.clock <= clock)) break
      url = previous
    }
    return pages
  }

  private async startList(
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
    this.creators.set(messageList.url, { account: initial.author, device })
    const index = await this.contents.index(channel, initial.author)
    await index.change((d) => (d.messages = messageList.url))
    return messageList
  }

  send(args: {
    channel: DocHandle<ZernoChannel>
    author: string
    content: string
    replyTo?: string
    files?: ZernoFile[]
    forwarded?: ZernoForwarded
    /** The newest message it follows, by default of those on this device */
    after?: number
  }): Promise<void> {
    return this.inTurn(args.channel, () => this.append(args))
  }

  private async append(args: Parameters<MessageService["send"]>[0]) {
    let messageList = await this.myList(args.channel, args.author)

    if (messageList.fullDoc().messages.length >= PAGE_SIZE) {
      messageList = await this.startList(args.channel, {
        author: args.author,
        messages: [],
        reactions: {},
        keepsReactions: true,
        clock: messageList.fullDoc().clock,
        previous: messageList.url,
      })
    }

    const after = args.after ?? (await this.newestClock(args.channel))
    const clock = Math.max(after, messageList.fullDoc().clock) + 1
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
        ...(args.forwarded && { forwarded: args.forwarded }),
      })
    })
  }

  private async newestClock(channel: DocHandle<ZernoChannel>): Promise<number> {
    let newest = 0
    const { messages } = await this.contents.read(channel)
    for (const url of Object.values(messages)) {
      const state = this.zerno.repo.query<ZernoMessageList>(url).state()
      if (state.status !== "ready") continue
      newest = Math.max(newest, state.handle.fullDoc().clock)
    }
    return newest
  }

  /** Adds your `emoji` to the message, or takes it back from all your devices */
  async toggleReaction(args: {
    channel: DocHandle<ZernoChannel>
    message: ZernoMessage
    emoji: string
    author: string
  }) {
    const { id, clock } = args.message
    const account = await this.zerno.accounts.find(args.author)
    const { messages } = await this.contents.read(args.channel)
    const mine: DocHandle<ZernoMessageList>[] = []
    for (const device of await this.zerno.accounts.devices(account)) {
      const newest = messages[toHex(device.toBytes())]
      mine.push(...(await this.pagesSince(newest, clock)))
    }

    const reacted = mine.filter((list) =>
      list.fullDoc().reactions[id]?.includes(args.emoji)
    )
    if (reacted.length > 0) {
      for (const list of reacted) {
        await list.change((d) => {
          const emojis = d.reactions[id]
          emojis.splice(emojis.indexOf(args.emoji), 1)
          if (emojis.length === 0) delete d.reactions[id]
        })
      }
    } else {
      await this.inTurn(args.channel, async () => {
        const list = await this.myList(args.channel, args.author)
        await list.change((d) => {
          // Read back after assigning: the assigned [] is not the document's list
          d.reactions[id] ??= []
          d.reactions[id].push(args.emoji)
        })
      })
    }
  }

  async edit(args: { messageList: AutomergeUrl; id: string; content: string }) {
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

  async delete(args: { messageList: AutomergeUrl; id: string }) {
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
