import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoMessageList } from "./messages.js"

const OUTBOX_KEY = "zerno-web.outbox"

type DeliveredListener = (
  list: DocHandle<ZernoMessageList>,
  ids: string[] /* ZernoMessage.id */
) => void

/** Messages written on this device that no relay has yet, also over a restart */
export class OutboxService {
  private readonly zerno: Zerno
  private readonly lists: Record<
    AutomergeUrl /* ZernoMessageList */,
    string[] /* ZernoMessage.id */
  >
  private readonly followed = new Set<AutomergeUrl>()
  private readonly listeners = new Set<() => void>()
  private delivered: DeliveredListener = () => {}
  /** Another set after every change */
  ids: ReadonlySet<string> = new Set()

  constructor(zerno: Zerno) {
    this.zerno = zerno
    this.lists = JSON.parse(localStorage.getItem(OUTBOX_KEY) ?? "{}")
    this.ids = new Set(Object.values(this.lists).flat())
    for (const url of Object.keys(this.lists)) {
      this.resume(url as AutomergeUrl).catch(console.error)
    }
  }

  /** Call it before the change that has the message is awaited */
  add(list: DocHandle<ZernoMessageList>, id: string) {
    this.lists[list.url] ??= []
    this.lists[list.url].push(id)
    this.save()
    this.follow(list).catch(console.error)
  }

  remove(listUrl: AutomergeUrl, id: string) {
    const ids = this.lists[listUrl]
    if (!ids?.includes(id)) return
    this.lists[listUrl] = ids.filter((other) => other !== id)
    this.save()
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => void this.listeners.delete(listener)
  }

  /** One listener, called when a relay has the messages */
  onDelivered(listener: DeliveredListener) {
    this.delivered = listener
  }

  private async resume(listUrl: AutomergeUrl) {
    const list = await this.zerno.documents.lookUp<ZernoMessageList>(listUrl)
    if (list) await this.follow(list)
  }

  private async follow(list: DocHandle<ZernoMessageList>) {
    if (this.followed.has(list.url)) return
    this.followed.add(list.url)
    await this.zerno.documents.delivered(list)
    this.followed.delete(list.url)
    const ids = this.lists[list.url] ?? []
    delete this.lists[list.url]
    this.save()
    this.delivered(list, ids)
  }

  private save() {
    localStorage.setItem(OUTBOX_KEY, JSON.stringify(this.lists))
    this.ids = new Set(Object.values(this.lists).flat())
    for (const listener of this.listeners) listener()
  }
}
