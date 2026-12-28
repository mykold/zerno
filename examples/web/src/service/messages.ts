import { ImmutableString } from "@automerge/automerge"
import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import {
  isPhoto,
  isSticker,
  isVideo,
  isVoice,
  type FileService,
  type ZernoFile,
} from "./files.js"
import type { OutboxService } from "./outbox.js"
import type { PushService } from "./push.js"
import {
  lastVote,
  toggleOption,
  type ZernoPoll,
  type ZernoVote,
} from "./polls.js"

// Every page is a document with its own keys, and keyhive slows down with the
// square of their number; a page of 300 opens about as fast as one of 100
export const PAGE_SIZE = 300
// To open one takes 45 ms, and what you type waits for all that are opening
const SEARCHED_AT_ONCE = 2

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
  poll?: ZernoPoll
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
// messages live in the list of whoever reacted, and votes in that of the voter
export interface ZernoMessageList {
  author: string /* Account id */
  messages: ZernoMessage[]
  reactions: Record<string /* ZernoMessage.id */, string[] /* emoji */>
  votes?: Record<string /* ZernoMessage.id */, ZernoVote>
  clock: number /* ZernoMessage.clock */
  previous?: AutomergeUrl /* ZernoMessageList */
  // Reactions and votes stay in the page that was the newest when they were made.
  // A page from before 2026-12-16 has a copy of all the older ones instead, and
  // nothing rewrites it. Ask `olderReactions`, not the field
  keepsReactions?: boolean
}

/** The page before this one, if it has reactions and votes that this one lacks */
export function olderReactions(
  list: ZernoMessageList
): AutomergeUrl | undefined {
  if (list.keepsReactions) return list.previous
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

/** What a search found, one page of a list at a time */
export interface FoundMessage {
  channelUrl: AutomergeUrl
  message: ZernoMessage
}

/** The message as one line of text, also when it has only files */
export function messageText(message: ZernoMessage): string {
  if (message.poll) return `Poll: ${message.content.val}`
  if (message.content.val) return message.content.val
  const files = message.files ?? []
  if (files.length === 0) return ""
  if (files.length === 1 && isSticker(files[0])) return "Sticker"
  if (files.every(isPhoto)) {
    return files.length === 1 ? "Photo" : `${files.length} photos`
  }
  if (files.length === 1 && isVoice(files[0])) return "Voice message"
  if (files.length === 1 && isVideo(files[0])) return "Video"
  return files.length === 1 ? files[0].name : `${files.length} files`
}

/** What a search looks through: also what is said in a voice message */
export function searchedText(message: ZernoMessage): string {
  const texts = [messageText(message)]
  for (const { voice } of message.files ?? []) {
    if (voice?.text) texts.push(voice.text.val)
  }
  return texts.join("\n")
}

export class MessageService {
  private readonly zerno: Zerno
  private readonly files: FileService
  private readonly contents: ContentService
  private readonly outbox: OutboxService
  private readonly push: PushService
  private readonly queues = new Map<AutomergeUrl, Promise<unknown>>()
  // Those whose account is not known yet are by their device
  private readonly devices = new Map<
    AutomergeUrl /* ZernoMessageList */,
    string /* Device id */
  >()
  private readonly authors = new Map<
    AutomergeUrl /* ZernoMessageList */,
    string /* Account id or Device id */
  >()

  constructor(
    zerno: Zerno,
    files: FileService,
    contents: ContentService,
    outbox: OutboxService,
    push: PushService
  ) {
    this.zerno = zerno
    this.files = files
    this.contents = contents
    this.outbox = outbox
    this.push = push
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
  author(listUrl: AutomergeUrl): string | undefined {
    return this.authors.get(listUrl)
  }

  /** The device that made the list, known together with {@link author} */
  device(listUrl: AutomergeUrl): string | undefined {
    return this.devices.get(listUrl)
  }

  /** An account, or a device if it is of none of `accounts` */
  async findAuthor(args: {
    listUrl: AutomergeUrl
    /** Who it can be: the one the list names and everyone you know */
    accounts: string[]
  }): Promise<string | undefined> {
    const known = this.authors.get(args.listUrl)
    if (known && args.accounts.includes(known)) return known
    const device = await this.zerno.power.maker(args.listUrl)
    if (!device) return known
    this.devices.set(args.listUrl, device)
    const account = await this.zerno.accounts.owner({
      device,
      accounts: args.accounts.filter((id) => ACCOUNT_ID.test(id)),
    })
    // Whoever is no longer in `accounts` stays the author
    if (account || !known) this.authors.set(args.listUrl, account ?? device)
    return this.authors.get(args.listUrl)
  }

  /**
   * Goes through everything that was written in the channels: first the newest
   * page of everyone, then the ones before. A page that is not on this device
   * yet does not hold up the others. Yields the matches of each page, with
   * `hasNewer` until the newest page of everyone was seen
   */
  async *search(args: {
    channels: DocHandle<ZernoChannel>[]
    /** Who can be an author, as in {@link findAuthor} */
    accounts: string[]
    matches: (message: ZernoMessage) => boolean
    signal: AbortSignal
  }): AsyncGenerator<{ found: FoundMessage[]; hasNewer: boolean }> {
    const { accounts, matches, signal } = args
    const { documents } = this.zerno
    const seen = new Set<AutomergeUrl>()
    const opening = new Map<
      AutomergeUrl,
      Promise<{
        listUrl: AutomergeUrl
        channelUrl: AutomergeUrl
        list: ZernoMessageList | undefined
      }>
    >()
    const open = (channelUrl: AutomergeUrl, listUrl: AutomergeUrl) => {
      // Any client can write pages that go round in a circle
      if (seen.has(listUrl)) return
      seen.add(listUrl)
      const page = documents
        .lookUp<ZernoMessageList>(listUrl, { signal })
        .then((list) => ({ listUrl, channelUrl, list: list?.fullDoc() }))
      opening.set(listUrl, page)
    }

    for (const channel of args.channels) {
      const { messages } = await this.contents.read(channel)
      for (const listUrl of Object.values(messages)) open(channel.url, listUrl)
    }
    const newest = new Set(opening.keys())
    const older: [channelUrl: AutomergeUrl, listUrl: AutomergeUrl][] = []
    for (;;) {
      while (older.length > 0 && opening.size < SEARCHED_AT_ONCE) {
        open(...older.shift()!)
      }
      if (opening.size === 0) return
      const { listUrl, channelUrl, list } = await Promise.race(opening.values())
      opening.delete(listUrl)
      newest.delete(listUrl)
      if (!list) continue
      const author = await this.findAuthor({
        listUrl,
        accounts: [list.author, ...accounts],
      })
      if (author) {
        const matched = withAuthor(list, author).messages.filter(matches)
        const found = matched.map((message) => ({ channelUrl, message }))
        yield { found, hasNewer: newest.size > 0 }
      }
      if (list.previous) older.push([channelUrl, list.previous])
    }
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
   * The pages that can have a reaction to a message or a vote in it, from the
   * newest one of a device: a page started after it was seen has only messages
   * with a later clock
   */
  private async pagesSince(
    newestUrl: AutomergeUrl | undefined,
    clock: number
  ): Promise<DocHandle<ZernoMessageList>[]> {
    const pages: DocHandle<ZernoMessageList>[] = []
    let url = newestUrl
    while (url) {
      const page: DocHandle<ZernoMessageList> =
        await this.zerno.documents.find<ZernoMessageList>(url)
      pages.push(page)
      const list = page.fullDoc()
      if (list.messages.some((message) => message.clock <= clock)) break
      url = olderReactions(list)
    }
    return pages
  }

  /** The same for all devices of an account */
  private async pagesOfAccount(args: {
    channel: DocHandle<ZernoChannel>
    account: string
    clock: number
  }): Promise<DocHandle<ZernoMessageList>[]> {
    const { messages } = await this.contents.read(args.channel)
    const pages: DocHandle<ZernoMessageList>[] = []
    for (const device of await this.zerno.accounts.devices(args.account)) {
      pages.push(...(await this.pagesSince(messages[device], args.clock)))
    }
    return pages
  }

  private async startList(
    channel: DocHandle<ZernoChannel>,
    initial: ZernoMessageList
  ): Promise<DocHandle<ZernoMessageList>> {
    const { group } = channel.fullDoc()
    const messageList = await this.zerno.documents.create<ZernoMessageList>(
      initial,
      { group, power: Power.read() }
    )
    // The other devices of the author change it too
    await this.zerno.power.grant({
      id: messageList.url,
      member: initial.author,
      power: Power.edit(),
    })
    this.authors.set(messageList.url, initial.author)
    this.devices.set(messageList.url, this.zerno.identity.id)
    const index = await this.contents.index(channel, initial.author)
    await index.change((d) => (d.messages = messageList.url))
    return messageList
  }

  /** Without the power a change would stay on this device, and nobody else see it */
  private async findToChange(
    listUrl: AutomergeUrl
  ): Promise<DocHandle<ZernoMessageList>> {
    const canChange = await this.zerno.power.hasAtLeast({
      id: listUrl,
      member: this.zerno.identity.id,
      power: Power.edit(),
    })
    if (!canChange) {
      throw new Error(
        "Open Zerno on the device that you wrote it on, then try again"
      )
    }
    return await this.zerno.documents.find<ZernoMessageList>(listUrl)
  }

  /** Resolves with the list that it is in */
  send(args: {
    channel: DocHandle<ZernoChannel>
    author: string
    content: string
    replyTo?: string
    files?: ZernoFile[]
    poll?: ZernoPoll
    forwarded?: ZernoForwarded
    /** The newest message it follows, by default of those on this device */
    after?: number
  }): Promise<AutomergeUrl> {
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
    const message: ZernoMessage = {
      id: crypto.randomUUID(),
      author: args.author,
      content: new ImmutableString(args.content),
      clock,
      createdAt: Date.now(),
    }
    if (args.replyTo) message.replyTo = args.replyTo
    if (args.files?.length) message.files = args.files
    // Copied: a forwarded one is already in a document
    if (args.poll) message.poll = structuredClone(args.poll)
    if (args.forwarded) message.forwarded = args.forwarded
    const stored = messageList.change((d) => {
      d.clock = clock
      d.messages.push(message)
    })
    this.push.add(args.channel, message.id)
    this.outbox.add(messageList, message.id)
    await stored
    return messageList.url
  }

  /** The newest message of everyone else, of what is on this device */
  async newestOfOthers(
    channel: DocHandle<ZernoChannel>,
    account: string
  ): Promise<Record<string /* Account id */, number /* clock */>> {
    const newest: Record<string, number> = {}
    const { messages } = await this.contents.read(channel)
    for (const url of Object.values(messages)) {
      const author = this.author(url)
      const last = this.zerno.documents
        .get<ZernoMessageList>(url)
        ?.fullDoc()
        .messages.at(-1)
      if (!author || !last || author === account) continue
      newest[author] = Math.max(newest[author] ?? 0, last.clock)
    }
    return newest
  }

  private async newestClock(channel: DocHandle<ZernoChannel>): Promise<number> {
    let newest = 0
    const { messages } = await this.contents.read(channel)
    for (const url of Object.values(messages)) {
      const list = this.zerno.documents.get<ZernoMessageList>(url)
      if (list) newest = Math.max(newest, list.fullDoc().clock)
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
    const mine = await this.pagesOfAccount({
      channel: args.channel,
      account: args.author,
      clock,
    })

    const reacted = mine.filter((list) =>
      list.fullDoc().reactions[id]?.includes(args.emoji)
    )
    if (reacted.length > 0) {
      for (const { url } of reacted) {
        const list = await this.findToChange(url)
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

  /** Votes for `option` of the poll in the message, or takes it back */
  toggleVote(args: {
    channel: DocHandle<ZernoChannel>
    message: ZernoMessage
    option: number
    author: string
  }): Promise<void> {
    const { id, clock, poll } = args.message
    if (!poll) throw new Error("The message has no poll")
    return this.inTurn(args.channel, async () => {
      const mine = await this.pagesOfAccount({
        channel: args.channel,
        account: args.author,
        clock,
      })
      let vote: ZernoVote | undefined
      for (const list of mine) {
        vote = lastVote(vote, list.fullDoc().votes?.[id])
      }
      const options = toggleOption(poll, vote, args.option)
      // Later than the last one even if the clock of that device is ahead
      const at = Math.max(Date.now(), (vote?.at ?? 0) + 1)
      const list = await this.myList(args.channel, args.author)
      await list.change((d) => {
        d.votes ??= {}
        d.votes[id] = { options, at }
      })
    })
  }

  async edit(args: { listUrl: AutomergeUrl; id: string; content: string }) {
    const messageList = await this.findToChange(args.listUrl)
    await messageList.change((d) => {
      const message = d.messages.find((message) => message.id === args.id)
      if (!message) throw new Error("Message not found")
      const content = args.content.trim()
      if (message.content.val === content) return
      message.content = new ImmutableString(content)
      message.editedAt = Date.now()
    })
  }

  /** What is said in your voice message */
  async setVoiceText(args: {
    listUrl: AutomergeUrl
    fileId: string
    text: string
    /** Stays as it was when only the text is corrected */
    language?: string
  }) {
    const messageList = await this.findToChange(args.listUrl)
    await messageList.change((d) => {
      for (const { files = [] } of d.messages) {
        const voice = files.find(({ id }) => id === args.fileId)?.voice
        if (!voice) continue
        voice.text = new ImmutableString(args.text)
        if (args.language) {
          voice.language = new ImmutableString(args.language)
        }
        return
      }
      throw new Error("Message not found")
    })
  }

  async delete(args: { listUrl: AutomergeUrl; id: string }) {
    const messageList = await this.findToChange(args.listUrl)
    const files =
      messageList.fullDoc().messages.find((message) => message.id === args.id)
        ?.files ?? []
    await messageList.change((d) => {
      const index = d.messages.findIndex((message) => message.id === args.id)
      if (index === -1) throw new Error("Message not found")
      d.messages.splice(index, 1)
    })
    this.outbox.remove(args.listUrl, args.id)

    for (const file of files) {
      // Other messages point to the same sticker
      if (!file.sticker) await this.files.delete(file)
    }
  }
}
