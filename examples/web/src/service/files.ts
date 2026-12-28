import type { ImmutableString } from "@automerge/automerge"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { Power, toHex } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import type { StorageService } from "./storage.js"

const MB = 1024 * 1024

export const MAX_FILE_SIZE = 10 * MB
export const MAX_FILES_PER_MESSAGE = 10

const MAX_FILES_PER_LIST = 10
const MAX_LIST_SIZE = 4 * MB
// Larger files get a list of their own
const MAX_SHARED_FILE_SIZE = MB

// A change travels as one frame and everything else waits behind it, so on a
// slow connection a whole file in one change stops the chat
const CHUNK_SIZE = 128 * 1024

/** What is shown as a photo; everything else, SVG included, is a download */
const PHOTO_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]

/** What the recorders write. Everything else that sounds is a download */
const VOICE_TYPES = ["audio/webm", "audio/mp4"]

/** What is played in its place, if the browser of the reader knows it */
const VIDEO_TYPES = ["video/mp4", "video/webm", "video/quicktime"]

/** A file in a message. Its bytes are in `list` */
export interface ZernoFile {
  id: string
  list: AutomergeUrl /* ZernoFileList */
  name: string
  type: string /* MIME */
  size: number /* bytes */
  photo?: ZernoPhoto
  voice?: ZernoVoice
  /** Only if the device of the sender could play it */
  video?: ZernoVideo
  /** SHA-256 of a sticker: the same picture in any channel */
  sticker?: string
}

export interface ZernoPhoto {
  width: number
  height: number
  /** A tiny version, shown until the file arrives */
  preview: Uint8Array
}

/** Recorded in the app, not a sound file that was picked */
export interface ZernoVoice {
  seconds: number
  /** How loud it is from the start to the end, a bar in a byte */
  wave: Uint8Array
  /** What is said in it, made by the device of the author */
  text?: ImmutableString
  /** The code of the language that it was heard in, missing in older ones */
  language?: ImmutableString
}

export interface ZernoVideo {
  /** 0 if the file does not say it */
  seconds: number
  /** A frame of it, a file of its own: a video may wait until it is asked for */
  poster: ZernoFile
}

/** A {@link ZernoVideo} before it is sent */
export interface ZernoUnsentVideo {
  seconds: number
  poster: ZernoUnsentFile
}

/** A file picked on this device and not sent yet */
export interface ZernoUnsentFile {
  id: string
  name: string
  type: string /* MIME */
  bytes: Uint8Array
  photo?: ZernoPhoto
  voice?: ZernoVoice
  video?: ZernoUnsentVideo
  sticker?: string
  /** Who saves it chooses first, all that is here gets into a document */
  metadata?: never
}

// Only the sender writes their file list, like their message list
export interface ZernoFileList {
  files: Record<string /* ZernoFile.id */, Uint8Array[] /* chunks */>
}

/** A file that passed {@link isPhoto} */
export type ZernoPhotoFile = ZernoFile & { photo: ZernoPhoto }

/** A file that passed {@link isVoice} */
export type ZernoVoiceFile = ZernoFile & { voice: ZernoVoice }

/** A file that passed {@link isVideo} */
export type ZernoVideoFile = ZernoFile & {
  video: ZernoVideo & { poster: ZernoPhotoFile }
}

/** A file that passed {@link isSticker} */
export type ZernoStickerFile = ZernoPhotoFile & { sticker: string }

// `type` comes from the sender, so it is checked against what we show
export function isPhoto(file: ZernoFile): file is ZernoPhotoFile {
  return !!file.photo && PHOTO_TYPES.includes(file.type)
}

export function isVoice(file: ZernoFile): file is ZernoVoiceFile {
  return !!file.voice && VOICE_TYPES.includes(file.type)
}

export function isVideo(file: ZernoFile): file is ZernoVideoFile {
  return (
    !!file.video &&
    VIDEO_TYPES.includes(file.type) &&
    isPhoto(file.video.poster)
  )
}

export function isSticker(file: ZernoFile): file is ZernoStickerFile {
  return !!file.sticker && isPhoto(file)
}

export async function stickerHash(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes as BufferSource)
  return toHex(new Uint8Array(hash))
}

function sizeOf(chunks: Uint8Array[]): number {
  let size = 0
  for (const chunk of chunks) size += chunk.length
  return size
}

export function hasRoom(
  list: ZernoFileList,
  size: number,
  maxFiles = MAX_FILES_PER_LIST
): boolean {
  const files = Object.values(list.files)
  let used = 0
  for (const chunks of files) used += sizeOf(chunks)
  return files.length < maxFiles && used + size <= MAX_LIST_SIZE
}

/** The chunks of `file`, `undefined` until all of them are on this device */
export function fileChunks(
  list: ZernoFileList,
  file: ZernoFile
): Uint8Array[] | undefined {
  const chunks = list.files[file.id]
  if (!chunks || sizeOf(chunks) !== file.size) return undefined
  return chunks
}

export class FileService {
  private readonly zerno: Zerno
  private readonly relays: WebSocketNetworkAdapter[]
  private readonly storage: StorageService
  private readonly contents: ContentService

  // Opening a list brings all of it from the relay, so only these are opened
  private readonly requested = new Set<AutomergeUrl /* ZernoFileList */>()
  private readonly listeners = new Set<() => void>()

  constructor(
    zerno: Zerno,
    relays: WebSocketNetworkAdapter[],
    storage: StorageService,
    contents: ContentService
  ) {
    this.zerno = zerno
    this.relays = relays
    this.storage = storage
    this.contents = contents
  }

  /** Lets the file load, with the others in its list */
  request(file: ZernoFile) {
    if (this.requested.has(file.list)) return
    this.requested.add(file.list)
    for (const listener of this.listeners) listener()
  }

  isRequested(file: ZernoFile): boolean {
    return this.requested.has(file.list)
  }

  onRequest(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Whether the file is stored here */
  async isOnDevice(file: ZernoFile): Promise<boolean> {
    const { size } = await this.storage.measureDocument(file.list)
    return size >= file.size
  }

  /** Stores the file, resolves once the relay has it or while offline */
  async save(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    file: ZernoUnsentFile
    onProgress: (bytes: number) => void
  }): Promise<ZernoFile> {
    const { video, ...file } = args.file
    let poster: ZernoFile | undefined
    if (video) {
      poster = await this.save({
        ...args,
        file: video.poster,
        onProgress: () => {},
      })
    }
    const list = await this.myFileList(args, file.bytes.length)
    const saved = await this.write({ ...args, file, list })
    if (video && poster) saved.video = { seconds: video.seconds, poster }
    return saved
  }

  /** The same into a list that you have */
  async write<T extends ZernoFileList>(args: {
    list: DocHandle<T>
    file: Omit<ZernoUnsentFile, "video">
    onProgress?: (bytes: number) => void
  }): Promise<ZernoFile> {
    const { list } = args
    const { bytes, ...about } = args.file

    await list.change((d: ZernoFileList) => {
      d.files[about.id] = []
    })
    for (let start = 0; start < bytes.length; start += CHUNK_SIZE) {
      const chunk = bytes.slice(start, start + CHUNK_SIZE)
      // Listens before the change, so a quick answer is not missed
      const delivered = this.waitForDelivery(list)
      await list.change((d: ZernoFileList) => {
        d.files[about.id].push(chunk)
      })
      await delivered
      args.onProgress?.(chunk.length)
    }

    const file = { ...about, list: list.url, size: bytes.length }
    this.request(file)
    return file
  }

  /** The chunks of the file, waits until all of them reach this device */
  async load(file: ZernoFile): Promise<Uint8Array[]> {
    this.request(file)
    const list = await this.zerno.documents.find<ZernoFileList>(file.list)
    return await new Promise((resolve) => {
      const check = () => {
        const chunks = fileChunks(list.fullDoc(), file)
        if (!chunks) return
        list.removeListener("change", check)
        resolve(chunks)
      }
      list.on("change", check)
      check()
    })
  }

  /** The same file to send to another channel, waits until it is here */
  async copy(file: ZernoFile): Promise<ZernoUnsentFile> {
    const chunks = await this.load(file)
    const copy: ZernoUnsentFile = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      bytes: new Uint8Array(await new Blob(chunks as BlobPart[]).arrayBuffer()),
    }
    // An object of one document cannot be put into another
    if (file.photo) copy.photo = { ...file.photo }
    if (file.voice) copy.voice = { ...file.voice }
    if (file.video) {
      const { seconds, poster } = file.video
      copy.video = { seconds, poster: await this.copy(poster) }
    }
    // Not the one that the sender wrote
    if (file.sticker) copy.sticker = await stickerHash(copy.bytes)
    return copy
  }

  /** Its bytes stay in the encrypted history of the list */
  async delete(file: ZernoFile) {
    if (file.video) await this.delete(file.video.poster)
    const list = await this.zerno.documents.find<ZernoFileList>(file.list)
    await list.change((d) => {
      delete d.files[file.id]
    })
  }

  /** This device's file list in `channel`, a new one if `size` does not fit */
  private async myFileList(
    args: { channel: DocHandle<ZernoChannel>; author: string },
    size: number
  ): Promise<DocHandle<ZernoFileList>> {
    const { channel, author } = args
    if (size > MAX_SHARED_FILE_SIZE)
      return await this.startFileList(channel, author)

    const index = await this.contents.index(channel, author)
    const { files } = index.fullDoc()
    if (files) {
      const list = await this.zerno.documents.find<ZernoFileList>(files)
      if (hasRoom(list.fullDoc(), size)) return list
    }

    const list = await this.startFileList(channel, author)
    await index.change((d) => (d.files = list.url))
    return list
  }

  private async startFileList(
    channel: DocHandle<ZernoChannel>,
    author: string
  ): Promise<DocHandle<ZernoFileList>> {
    const { group } = channel.fullDoc()
    const list = await this.zerno.documents.create<ZernoFileList>(
      { files: {} },
      { group, power: Power.read() }
    )
    // A message can be deleted from any device of its author
    await this.zerno.power.grant({
      id: list.url,
      member: author,
      power: Power.edit(),
    })
    return list
  }

  /** Resolves once a relay has every change of the list, or is gone */
  private waitForDelivery<T>(list: DocHandle<T>): Promise<void> {
    return new Promise((resolve) => {
      const unsubscribes: (() => void)[] = []
      const finish = () => {
        list.removeListener("remote-heads", onRemoteHeads)
        for (const unsubscribe of unsubscribes) unsubscribe()
        resolve()
      }
      const onRemoteHeads = ({ heads }: { heads: string[] }) => {
        if (heads.join() === list.heads().join()) finish()
      }
      const onStatus = () => {
        if (!this.relays.some((relay) => relay.status === "connected")) finish()
      }
      list.on("remote-heads", onRemoteHeads)
      for (const relay of this.relays) {
        unsubscribes.push(relay.subscribe(onStatus))
      }
      onStatus()
    })
  }
}
