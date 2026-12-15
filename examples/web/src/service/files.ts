import type { AutomergeUrl, DocHandle } from "@automerge/automerge-repo"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { Power, type Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"

const MB = 1024 * 1024

export const MAX_FILE_SIZE = 10 * MB
export const MAX_ATTACHMENTS = 10

const PAGE_FILES = 10
const PAGE_SIZE = 4 * MB
// Larger files get a document of their own
const SHARED_FILE_SIZE = MB

// A change travels as one frame and everything else waits behind it, so on a
// slow connection a whole file in one change stops the chat
const CHUNK_SIZE = 128 * 1024

export interface ZernoFilePage {
  files: Record<string /* ZernoAttachment.id */, Uint8Array[]>
}

export interface ZernoImage {
  width: number
  height: number
  /** A tiny version, shown until the file arrives */
  preview: Uint8Array
}

export interface ZernoAttachment {
  id: string
  page: AutomergeUrl /* ZernoFilePage */
  name: string
  type: string /* MIME */
  size: number /* bytes */
  image?: ZernoImage
}

/** A file ready to be sent */
export interface ZernoFile {
  name: string
  type: string /* MIME */
  bytes: Uint8Array
  image?: ZernoImage
}

function sizeOf(chunks: Uint8Array[]): number {
  let size = 0
  for (const chunk of chunks) size += chunk.length
  return size
}

function hasRoom(page: ZernoFilePage, size: number): boolean {
  const files = Object.values(page.files)
  let used = 0
  for (const chunks of files) used += sizeOf(chunks)
  return files.length < PAGE_FILES && used + size <= PAGE_SIZE
}

/** The file in chunks, `undefined` until all of it is on this device */
export function readFile(
  page: ZernoFilePage,
  attachment: ZernoAttachment
): Uint8Array[] | undefined {
  const chunks = page.files[attachment.id]
  if (!chunks || sizeOf(chunks) !== attachment.size) return undefined
  return chunks
}

export class FileService {
  private readonly zerno: Zerno
  private readonly relays: WebSocketNetworkAdapter[]

  constructor(zerno: Zerno, relays: WebSocketNetworkAdapter[]) {
    this.zerno = zerno
    this.relays = relays
  }

  /** Stores the file, resolves once the relay has it or while offline */
  async save(args: {
    channel: DocHandle<ZernoChannel>
    file: ZernoFile
    onProgress: (bytes: number) => void
  }): Promise<ZernoAttachment> {
    const { bytes, ...about } = args.file
    const id = crypto.randomUUID()
    const page = await this.pageFor(args.channel, bytes.length)

    await page.change((d) => {
      d.files[id] = []
    })
    for (let start = 0; start < bytes.length; start += CHUNK_SIZE) {
      const chunk = bytes.slice(start, start + CHUNK_SIZE)
      const delivered = this.delivered(page)
      await page.change((d) => {
        d.files[id].push(chunk)
      })
      await delivered
      args.onProgress(chunk.length)
    }

    return { ...about, id, page: page.url, size: bytes.length }
  }

  /** The file in chunks, waits until all of it reaches this device */
  async load(attachment: ZernoAttachment): Promise<Uint8Array[]> {
    const page = await this.zerno.documents.find<ZernoFilePage>(attachment.page)
    return await new Promise((resolve) => {
      const check = () => {
        const chunks = readFile(page.fullDoc(), attachment)
        if (!chunks) return
        page.removeListener("change", check)
        resolve(chunks)
      }
      page.on("change", check)
      check()
    })
  }

  /** Its bytes stay in the encrypted history of the page */
  async delete(attachment: ZernoAttachment) {
    const page = await this.zerno.documents.find<ZernoFilePage>(attachment.page)
    await page.change((d) => {
      delete d.files[attachment.id]
    })
  }

  private async pageFor(
    channel: DocHandle<ZernoChannel>,
    size: number
  ): Promise<DocHandle<ZernoFilePage>> {
    if (size > SHARED_FILE_SIZE) return await this.createPage(channel)

    const device = this.zerno.identity.id("string")
    const current = channel.fullDoc().files?.[device]
    if (current) {
      const page = await this.zerno.documents.find<ZernoFilePage>(current)
      if (hasRoom(page.fullDoc(), size)) return page
    }

    const page = await this.createPage(channel)
    await channel.change((d) => {
      d.files ??= {}
      d.files[device] = page.url
    })
    return page
  }

  private async createPage(
    channel: DocHandle<ZernoChannel>
  ): Promise<DocHandle<ZernoFilePage>> {
    const page = await this.zerno.documents.create<ZernoFilePage>({ files: {} })
    await this.zerno.groups.addDocument({
      group: channel.fullDoc().group,
      id: page.url,
      power: Power.read(),
    })
    return page
  }

  /** Resolves once a relay reports every change of the page, or is gone */
  private delivered(page: DocHandle<ZernoFilePage>): Promise<void> {
    return new Promise((resolve) => {
      const unsubscribes: (() => void)[] = []
      const finish = () => {
        page.removeListener("remote-heads", onRemoteHeads)
        for (const unsubscribe of unsubscribes) unsubscribe()
        resolve()
      }
      const onRemoteHeads = ({ heads }: { heads: string[] }) => {
        if (heads.join() === page.heads().join()) finish()
      }
      const onStatus = () => {
        if (!this.relays.some((relay) => relay.status === "connected")) finish()
      }
      page.on("remote-heads", onRemoteHeads)
      for (const relay of this.relays) {
        unsubscribes.push(relay.subscribe(onStatus))
      }
      onStatus()
    })
  }
}
