import { ImmutableString } from "@automerge/automerge"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import { createSenderKey, fromBase64Url, toBase64Url } from "../lib/web-push.js"
import type { ZernoChannel } from "./channels.js"
import type { ContentService, ZernoIndex } from "./contents.js"
import type { ZernoPush } from "./push-format.js"

const ADDRESS_KEY = "zerno-web.push-address"

/** What this device remembers of its address */
interface StoredAddress {
  endpoint: string
  senderKey: string /* base64url */
  senderSecret: string /* base64url */
  /** The channels that have it, with everyone who knows it from there */
  members: Record<AutomergeUrl /* ZernoChannel */, string[] /* Account id */>
}

export interface ToldChannel {
  channel: DocHandle<ZernoChannel>
  about: "all" | "forYou"
}

function readStored(): StoredAddress | undefined {
  const raw = localStorage.getItem(ADDRESS_KEY)
  return raw ? JSON.parse(raw) : undefined
}

function store(address: StoredAddress) {
  localStorage.setItem(ADDRESS_KEY, JSON.stringify(address))
}

/** Whether someone who shares no channel with you any more knows the address */
function hasLeft(
  before: StoredAddress["members"],
  now: StoredAddress["members"]
): boolean {
  const current = new Set(Object.values(now).flat())
  return Object.values(before)
    .flat()
    .some((id) => !current.has(id))
}

/** The address of this device for notifications, and who has it */
export class PushAddressService {
  private readonly zerno: Zerno
  private readonly contents: ContentService

  constructor(zerno: Zerno, contents: ContentService) {
    this.zerno = zerno
    this.contents = contents
  }

  /** Whether others tell this device about the channel while it is hidden */
  isTold(channelUrl: AutomergeUrl): boolean {
    return readStored()?.members[channelUrl] !== undefined
  }

  /** Lets exactly these channels tell this device about messages */
  async settle(args: {
    registration: ServiceWorkerRegistration
    account: string
    channels: ToldChannel[]
    /** Those that are not open yet, they stay as they are */
    pendingUrls: AutomergeUrl[]
  }): Promise<void> {
    const { registration, account } = args
    const before = readStored()
    const members: StoredAddress["members"] = {}
    const keep = (url: AutomergeUrl) => {
      if (before?.members[url]) members[url] = before.members[url]
    }
    for (const url of args.pendingUrls) keep(url)
    const channels: ToldChannel[] = []
    for (const told of args.channels) {
      const { url } = told.channel
      const { group } = told.channel.fullDoc()
      const found = await this.zerno.groups.members(group)
      // Not synced yet
      if (found.length === 0) keep(url)
      const ids = found.map(({ id }) => id)
      if (ids.length < 2 || !ids.includes(account)) continue
      members[url] = ids
      channels.push(told)
    }

    let subscription = await registration.pushManager.getSubscription()
    let stored = before
    if (
      !stored ||
      subscription?.endpoint !== stored.endpoint ||
      hasLeft(stored.members, members)
    ) {
      await subscription?.unsubscribe()
      const { senderKey, senderSecret } = await createSenderKey()
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: senderKey as BufferSource,
      })
      stored = {
        endpoint: subscription.endpoint,
        senderKey: toBase64Url(senderKey),
        senderSecret: toBase64Url(senderSecret),
        members: {},
      }
    }
    // Before the first write, or a run that is cut short forgets who knows it
    store({ ...stored, members: { ...before?.members, ...members } })

    for (const { channel, about } of channels) {
      await this.give({ channel, account, about, subscription, stored })
    }
    for (const url of Object.keys(before?.members ?? {}) as AutomergeUrl[]) {
      if (!members[url]) await this.takeBack(url, account)
    }
    store({ ...stored, members })
  }

  /** Nobody tells this device anything any more */
  async stop(account: string): Promise<void> {
    const registration = await navigator.serviceWorker?.getRegistration()
    const subscription = await registration?.pushManager?.getSubscription()
    await subscription?.unsubscribe()
    const stored = readStored()
    if (!stored) return
    const urls = Object.keys(stored.members) as AutomergeUrl[]
    for (const url of urls) await this.takeBack(url, account)
    localStorage.removeItem(ADDRESS_KEY)
  }

  private async give(args: {
    channel: DocHandle<ZernoChannel>
    account: string
    about: "all" | "forYou"
    subscription: PushSubscription
    stored: StoredAddress
  }) {
    const { about, subscription, stored } = args
    const index = await this.contents.index(args.channel, args.account)
    const known = index.fullDoc().push
    if (known?.endpoint.val === stored.endpoint && known.about.val === about) {
      return
    }
    const push: ZernoPush = {
      endpoint: new ImmutableString(stored.endpoint),
      publicKey: new Uint8Array(subscription.getKey("p256dh")!),
      secret: new Uint8Array(subscription.getKey("auth")!),
      senderKey: fromBase64Url(stored.senderKey),
      senderSecret: fromBase64Url(stored.senderSecret),
      about: new ImmutableString(about),
      origin: new ImmutableString(location.origin),
    }
    await index.change((d: ZernoIndex) => {
      if (d.push && d.push.endpoint.val === stored.endpoint) {
        d.push.about = push.about
      } else {
        d.push = push
      }
    })
  }

  private async takeBack(channelUrl: AutomergeUrl, account: string) {
    const channel = await this.zerno.documents.lookUp<ZernoChannel>(channelUrl)
    if (!channel) return
    const index = await this.contents.index(channel, account)
    if (!index.fullDoc().push) return
    await index.change((d: ZernoIndex) => {
      delete d.push
    })
  }
}
