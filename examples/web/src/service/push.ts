import { ImmutableString } from "@automerge/automerge"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import { channelPath } from "../lib/channel-link.js"
import { mentionsIn, previewOf } from "../lib/mentions.js"
import { findPushProxy, sendPush, type PushAddress } from "../lib/web-push.js"
import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import {
  messageText,
  type ZernoMessage,
  type ZernoMessageList,
} from "./messages.js"
import type { NoteService } from "./notes.js"
import type { OutboxService } from "./outbox.js"
import { readProfile, type ZernoProfile } from "./profiles.js"

const QUEUE_KEY = "zerno-web.push-queue"
const DAY = 24 * 60 * 60_000
// With the rest and the encryption it has to stay under 4096 bytes
const MAX_TEXT = 300 /* characters */
// The service has no such address any more
const GONE = [404, 410]

/** How a device is told about a channel while its app is closed */
export interface ZernoPush {
  endpoint: ImmutableString
  publicKey: Uint8Array
  secret: Uint8Array
  senderKey: Uint8Array
  senderSecret: Uint8Array
  /** Whoever writes decides whether to tell, an iPhone cannot stay silent */
  about: ImmutableString /* "all" or "forYou" */
  /** Where the app of this device is, it can be another one than yours */
  origin: ImmutableString
}

/** What `sw.js` gets, it decides how much of it to show */
export interface PushData {
  title: string
  body: string
  path: string
  tag: string
}

interface Queued {
  channelUrl: AutomergeUrl
  at: number /* ms */
}

/** Tells the devices of others about your messages, also when they are closed */
export class PushService {
  private readonly zerno: Zerno
  private readonly contents: ContentService
  private readonly notes: NoteService
  private readonly proxyUrls: string[]
  private readonly queue: Record<string /* ZernoMessage.id */, Queued>
  private readonly gone = new Set<string /* endpoint */>()
  private proxy: Promise<string | undefined> | undefined

  constructor(args: {
    zerno: Zerno
    contents: ContentService
    notes: NoteService
    outbox: OutboxService
    /** Where to look for a proxy */
    proxyUrls: string[]
  }) {
    this.zerno = args.zerno
    this.contents = args.contents
    this.notes = args.notes
    this.proxyUrls = args.proxyUrls
    this.queue = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? "{}")
    for (const [id, { at }] of Object.entries(this.queue)) {
      if (at < Date.now() - DAY) delete this.queue[id]
    }
    args.outbox.onDelivered((list, ids) => {
      for (const id of ids) this.tell(list, id).catch(console.error)
    })
  }

  /** `undefined` if nobody around passes notifications on */
  async findProxy(): Promise<string | undefined> {
    this.proxy ??= findPushProxy(this.proxyUrls)
    const found = await this.proxy
    // Maybe only this device was offline
    if (!found) this.proxy = undefined
    return found
  }

  /** Tells about the message once a relay has it, also after a restart */
  add(channel: DocHandle<ZernoChannel>, id: string) {
    this.queue[id] = { channelUrl: channel.url, at: Date.now() }
    this.save()
  }

  private save() {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(this.queue))
  }

  private async tell(list: DocHandle<ZernoMessageList>, id: string) {
    const queued = this.queue[id]
    if (!queued) return
    delete this.queue[id]
    this.save()
    const message = list.fullDoc().messages.find((other) => other.id === id)
    if (!message) return

    const channel = await this.zerno.documents.find<ZernoChannel>(
      queued.channelUrl
    )
    const receivers = await this.receivers(channel, message)
    if (receivers.length === 0) return
    const proxy = await this.findProxy()
    if (!proxy) return

    const data = await this.describe(channel, message)
    await Promise.all(
      receivers.map(async (push) => {
        const address = toAddress(push)
        const payload = toPayload(data, push.origin.val)
        const status = await sendPush({ proxy, address, payload })
        if (GONE.includes(status)) this.gone.add(address.endpoint)
      })
    )
  }

  /** The devices to tell, only of those who are in the channel now */
  private async receivers(
    channel: DocHandle<ZernoChannel>,
    message: ZernoMessage
  ): Promise<ZernoPush[]> {
    const { pushes, messages } = await this.contents.read(channel)
    const members = await this.zerno.groups.members(channel.fullDoc().group)
    const called = new Set(mentionsIn(message))
    if (members.length === 2) for (const { id } of members) called.add(id)
    const { replyTo } = message
    if (replyTo) {
      const author = this.authorOf(replyTo, Object.values(messages))
      if (author) called.add(author)
    }

    const receivers: ZernoPush[] = []
    for (const { id: account } of members) {
      if (account === message.author) continue
      const theirs = pushes.filter((push) => push.account === account)
      if (theirs.length === 0) continue
      const devices = await this.zerno.accounts.devices(account)
      for (const { device, push } of theirs) {
        if (!devices.includes(device)) continue
        if (push.about.val !== "all" && !called.has(account)) continue
        if (this.gone.has(push.endpoint.val)) continue
        receivers.push(push)
      }
    }
    return receivers
  }

  private authorOf(id: string, listUrls: AutomergeUrl[]): string | undefined {
    for (const url of listUrls) {
      const list = this.zerno.documents.get<ZernoMessageList>(url)?.fullDoc()
      if (list?.messages.some((message) => message.id === id)) {
        return list.author
      }
    }
    return undefined
  }

  private async describe(
    channel: DocHandle<ZernoChannel>,
    message: ZernoMessage
  ): Promise<PushData> {
    const { profiles } = await this.contents.read(channel)
    // What people call themselves: the names you gave them are only yours
    const nameOf = (account: string) => {
      const url = profiles[account]
      const profile = url && this.zerno.documents.get<ZernoProfile>(url)
      return (profile && readProfile(profile.fullDoc()).name) || "Someone"
    }
    const { name, group } = channel.fullDoc()
    let title = nameOf(message.author)
    const members = await this.zerno.groups.members(group)
    if (members.length > 2) title += ` in #${name}`
    const text = previewOf(messageText(message), nameOf, (link) =>
      this.notes.kindOf(link)
    )
    return {
      title,
      body: [...text].slice(0, MAX_TEXT).join(""),
      path: channelPath({ channelUrl: channel.url }),
      tag: channel.url,
    }
  }
}

function toAddress(push: ZernoPush): PushAddress {
  const { publicKey, secret, senderKey, senderSecret } = push
  const endpoint = push.endpoint.val
  return { endpoint, publicKey, secret, senderKey, senderSecret }
}

/** An iPhone shows this one by itself if `sw.js` could not show its own */
function toPayload(data: PushData, origin: string) {
  return {
    web_push: 8030,
    mutable: true,
    notification: {
      title: "Zerno",
      body: "New message",
      navigate: new URL(data.path, origin).href,
      data,
    },
  }
}
