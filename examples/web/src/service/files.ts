import type { ImmutableString } from "@automerge/automerge"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { Power, toHex } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import {
  countPieces,
  HASH,
  type SealedFile,
} from "../lib/sealed-files/sealed-file.js"
import {
  hasNoStore,
  type SealedFiles,
} from "../lib/sealed-files/sealed-files.js"
import type { FileStoreService } from "./file-stores.js"
import type { ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import type { StorageService } from "./storage.js"

const MB = 1024 * 1024

/** A document takes no more, the pieces of larger ones are outside of it */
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

/** A file in a message. Its bytes are in `list`, unless it is a large one */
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
  /**
   * Only of a large file: `list` has the hashes of its pieces, and they are
   * on the devices that have it and in a store, encrypted with this
   */
  key?: Uint8Array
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
  /** Those of a large file stay on the disk */
  bytes: Uint8Array | Blob
  photo?: ZernoPhoto
  voice?: ZernoVoice
  video?: ZernoUnsentVideo
  sticker?: string
  /** Who saves it chooses first, all that is here gets into a document */
  metadata?: never
}

/** A large file of another message, to be sent again as it is */
export interface ZernoForwardedFile extends Omit<ZernoUnsentFile, "bytes"> {
  sealed: SealedFile
}

export function unsentSize(
  file: Pick<ZernoUnsentFile, "bytes"> | Pick<ZernoForwardedFile, "sealed">
): number {
  if ("sealed" in file) return file.sealed.size
  const { bytes } = file
  return bytes instanceof Blob ? bytes.size : bytes.length
}

// Only the sender writes their file list, like their message list
export interface ZernoFileList {
  files: Record<string /* ZernoFile.id */, Uint8Array[] /* chunks */>
}

/** A file that passed {@link isLarge} */
export type ZernoLargeFile = ZernoFile & { key: Uint8Array }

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

export function isLarge(file: ZernoFile): file is ZernoLargeFile {
  return file.key instanceof Uint8Array
}

// `type` comes from the sender, so it is checked against what we show
export function isPhoto(file: ZernoFile): file is ZernoPhotoFile {
  return !!file.photo && !isLarge(file) && PHOTO_TYPES.includes(file.type)
}

export function isVoice(file: ZernoFile): file is ZernoVoiceFile {
  return !!file.voice && !isLarge(file) && VOICE_TYPES.includes(file.type)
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

async function toBytes(bytes: Uint8Array | Blob): Promise<Uint8Array> {
  if (bytes instanceof Uint8Array) return bytes
  return new Uint8Array(await bytes.arrayBuffer())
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

/** What the list has of the file, in bytes */
function listedSize(file: ZernoFile): number {
  return isLarge(file) ? countPieces(file.size) * HASH : file.size
}

/** The chunks of `file`, `undefined` until all of them are on this device */
export function fileChunks(
  list: ZernoFileList,
  file: ZernoFile
): Uint8Array[] | undefined {
  const chunks = list.files[file.id]
  if (!chunks || sizeOf(chunks) !== listedSize(file)) return undefined
  return chunks
}

export class FileService {
  private readonly zerno: Zerno
  private readonly relays: WebSocketNetworkAdapter[]
  private readonly storage: StorageService
  private readonly contents: ContentService
  private readonly sealed: SealedFiles
  private readonly stores: FileStoreService

  // Opening a list brings all of it from the relay, so only these are opened
  private readonly requested = new Set<AutomergeUrl /* ZernoFileList */>()
  private readonly listeners = new Set<() => void>()

  constructor(
    zerno: Zerno,
    relays: WebSocketNetworkAdapter[],
    storage: StorageService,
    contents: ContentService,
    sealed: SealedFiles,
    stores: FileStoreService
  ) {
    this.zerno = zerno
    this.relays = relays
    this.storage = storage
    this.contents = contents
    this.sealed = sealed
    this.stores = stores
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

  /** The largest file that can be sent now, in bytes */
  async largest(): Promise<number> {
    return Math.max(MAX_FILE_SIZE, await this.sealed.largestHere())
  }

  /** The largest one that others can load while this device is away */
  async largestToLeave(channel: DocHandle<ZernoChannel>): Promise<number> {
    const stores = this.stores.of(channel)
    return Math.max(MAX_FILE_SIZE, await this.sealed.largestInStore(stores))
  }

  /**
   * Stores the file, resolves once the relay has it or while offline. A large
   * one stays only on this device when there is no store with room for it
   */
  async save(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    file: ZernoUnsentFile | ZernoForwardedFile
    onProgress: (bytes: number) => void
    /** Stops only a large one */
    signal?: AbortSignal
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
    let saved: ZernoFile
    if ("sealed" in file || unsentSize(file) > MAX_FILE_SIZE) {
      saved = await this.saveLarge({ ...args, file })
    } else {
      const bytes = await toBytes(file.bytes)
      const list = await this.myFileList(args, bytes.length)
      saved = await this.write({ ...args, file: { ...file, bytes }, list })
    }
    if (video && poster) saved.video = { seconds: video.seconds, poster }
    return saved
  }

  /** The same into a list that you have */
  async write<T extends ZernoFileList>(args: {
    list: DocHandle<T>
    file: Omit<ZernoUnsentFile, "video" | "bytes"> & { bytes: Uint8Array }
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

  /** Its pieces go to a store if there is one, and their hashes to the list */
  private async saveLarge(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    file: Omit<ZernoUnsentFile, "video"> | Omit<ZernoForwardedFile, "video">
    onProgress: (bytes: number) => void
    signal?: AbortSignal
  }): Promise<ZernoFile> {
    const { signal } = args
    const stores = this.stores.of(args.channel)
    let about: Omit<ZernoUnsentFile, "video" | "bytes">
    let sealed: SealedFile
    if ("sealed" in args.file) {
      ;({ sealed, ...about } = args.file)
      const isHere = await this.sealed.isComplete(sealed)
      if (!isHere && !(await this.sealed.isInStore(sealed, stores))) {
        throw new Error(`Load ${about.name} first, the server has no copy.`)
      }
    } else {
      const { bytes, ...rest } = args.file
      about = rest
      const blob = bytes instanceof Blob ? bytes : new Blob([bytes.slice()])
      const key = crypto.getRandomValues(new Uint8Array(32))
      const hashes = await this.sealed.seal({ key, blob }, { signal })
      sealed = { key, hashes, size: blob.size }
    }

    let sent = 0
    const onProgress = (bytes: number) => {
      args.onProgress(bytes - sent)
      sent = bytes
    }
    let store: string | undefined
    try {
      store = await this.sealed.upload(
        sealed,
        { fileId: about.id, stores },
        { signal, onProgress }
      )
    } catch (e) {
      if (!hasNoStore(e)) throw e
    }
    const { hashes, key, size } = sealed
    const list = await this.myFileList(args, hashes.length)
    const file = { ...about, bytes: hashes }
    const saved = await this.write({ list, file })
    if (await this.sealed.isComplete(sealed)) {
      const { id, name: title } = about
      await this.sealed.keep(sealed, id, { title, isMine: true, store })
    }
    return { ...saved, size, key }
  }

  /** What it takes to get a large file, waits until this device knows it */
  async sealedOf(file: ZernoLargeFile): Promise<SealedFile> {
    const chunks = await this.load(file)
    const { key, size } = file
    return { key, size, hashes: await toBytes(new Blob(chunks as BlobPart[])) }
  }

  /**
   * The chunks that the list has of the file, waits until all of them reach
   * this device
   */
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

  /** The same file for a message in another channel */
  async forward(
    file: ZernoFile
  ): Promise<ZernoUnsentFile | ZernoForwardedFile> {
    if (!isLarge(file)) return await this.copy(file)
    const forwarded: ZernoForwardedFile = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      sealed: await this.sealedOf(file),
    }
    if (file.video) forwarded.video = await this.copyVideo(file.video)
    return forwarded
  }

  private async copyVideo(video: ZernoVideo): Promise<ZernoUnsentVideo> {
    const { seconds, poster } = video
    return { seconds, poster: await this.copy(poster) }
  }

  /** The same file with its bytes, waits until they are here */
  async copy(
    file: ZernoFile
  ): Promise<ZernoUnsentFile & { bytes: Uint8Array }> {
    const chunks = await this.load(file)
    const copy: ZernoUnsentFile & { bytes: Uint8Array } = {
      id: crypto.randomUUID(),
      name: file.name,
      type: file.type,
      bytes: await toBytes(new Blob(chunks as BlobPart[])),
    }
    // An object of one document cannot be put into another
    if (file.photo) copy.photo = { ...file.photo }
    if (file.voice) copy.voice = { ...file.voice }
    if (file.video) copy.video = await this.copyVideo(file.video)
    // Not the one that the sender wrote
    if (file.sticker) copy.sticker = await stickerHash(copy.bytes)
    return copy
  }

  /** Its bytes stay in the encrypted history of the list */
  async delete(file: ZernoFile) {
    if (file.video) await this.delete(file.video.poster)
    if (isLarge(file)) await this.deletePieces(file)
    const list = await this.zerno.documents.find<ZernoFileList>(file.list)
    await list.change((d) => {
      delete d.files[file.id]
    })
  }

  private async deletePieces(file: ZernoLargeFile) {
    try {
      const sealed = await this.sealedOf(file)
      const store = (await this.sealed.about(file.key))?.store
      await this.sealed.forget(sealed, file.id)
      await this.sealed.erase(sealed, file.id, store ? [store] : [])
    } catch (e) {
      // The store deletes it by itself later
      console.warn(`Could not delete the pieces of ${file.name}`, e)
    }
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
