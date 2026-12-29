import type { SealedFile } from "./sealed-file"
import { eraserOf, largestIn, localName, storeId } from "./sealed-file"
import {
  canKeepLargeFiles,
  deleteOtherFiles,
  deleteTemporaryFiles,
  FOLDER,
  folderSizes,
  TEMPORARY,
} from "./folders"

// MARK: What the worker does

interface Place {
  url: string | undefined
  /** Without another store it waits for this one however long it takes */
  isOnly: boolean
}

export interface Calls {
  /** Encrypts it into the files of this device, answers with the hashes */
  seal: { args: { key: Uint8Array; blob: Blob }; result: Uint8Array }
  /** From this device to the store, waits for a connection */
  upload: {
    args: { sealed: SealedFile; url: string; eraser: string; isOnly: boolean }
    result: void
  }
  /** The rest of it from the store to this device */
  load: { args: { sealed: SealedFile } & Place; result: void }
  /** A piece for the player, from the store if it is not here */
  read: {
    args: { sealed: SealedFile; n: number } & Place
    result: ArrayBuffer
  }
  /** The file itself, on the disk until the next start */
  open: { args: { sealed: SealedFile }; result: File }
  isComplete: { args: Pick<SealedFile, "key" | "size">; result: boolean }
  missing: { args: { sealed: SealedFile }; result: number[] }
  /** Encrypted, for another device */
  piece: {
    args: { sealed: Pick<SealedFile, "key" | "size">; n: number }
    result: ArrayBuffer
  }
  /** One from another device, `false` if it is not of the file */
  put: {
    args: { sealed: SealedFile; n: number; bytes: Uint8Array<ArrayBuffer> }
    result: boolean
  }
  remove: { args: { name: string }; result: void }
}

export type Request =
  | {
      [Name in keyof Calls]: {
        id: number
        name: Name
        args: Calls[Name]["args"]
      }
    }[keyof Calls]
  | { id: number; isAborted: true }

export type Answer =
  | { id: number; progress: number /* bytes */ }
  | { id: number; result: unknown }
  | { id: number; error: { name: string; message: string } }

export interface CallOptions {
  signal?: AbortSignal
  /** How much of the file is done, in bytes */
  onProgress?: (bytes: number) => void
}

interface Waiting {
  resolve: (result: never) => void
  reject: (error: Error) => void
  onProgress?: (bytes: number) => void
}

// MARK: SealedFiles

/** Which files of messages are on this device, by the name of the file here */
type Kept = Record<string, KeptAbout & { ids: string[] /* ZernoFile.id */ }>

export interface KeptAbout {
  size: number /* bytes */
  title?: string
  /** The store that you sent it to, to delete it there */
  store?: string
  /** Its name in a store. Missing before 2026-12-30 */
  storeId?: string
  /** You sent it from this device */
  isMine?: boolean
  /** When it was last needed, the oldest go first. Missing before 2026-12-29 */
  usedAt?: number /* ms */
}

const KEPT_KEY = "zerno-web.large-files"

function readKept(): Kept {
  return JSON.parse(localStorage.getItem(KEPT_KEY) ?? "{}")
}

const UNWANTED_KEY = "zerno-web.unwanted-files"
const MAX_UNWANTED = 1000

function readUnwanted(): string[] /* ZernoFile.id */ {
  return JSON.parse(localStorage.getItem(UNWANTED_KEY) ?? "[]")
}

/** A large file on this device, whole or a part of it */
/** `size` is what it takes here, less than the file while it loads */
export interface KeptFile extends KeptAbout {
  name: string
  ids: string[] /* ZernoFile.id */
}

/** Neither the store nor anyone who is there has the file */
export class FileGoneError extends Error {
  name = "FileGoneError"

  constructor() {
    super("Nobody who is online has the file.")
  }
}

/** The one from the worker is not of this class */
export const isGone = (e: unknown) => (e as Error).name === "FileGoneError"

/** The file can stay on this device alone */
export const hasNoStore = (e: unknown) =>
  ["NoStoreError", "StoreFullError", "StoreAwayError"].includes(
    (e as Error).name
  )

const isAway = (e: unknown) => (e as Error).name === "StoreAwayError"

class NoStoreError extends Error {
  name = "NoStoreError"
}

/** Files that are too large for a document: on this device and in a store */
export class SealedFiles {
  private readonly urls: string[]
  private worker: Worker | undefined
  private lastId = 0
  private readonly waiting = new Map<number, Waiting>()
  /** Whether there is a store at an address */
  private readonly answers = new Map<string, Promise<boolean>>()
  /** Where the pieces of a file were found last */
  private readonly places = new Map<string /* localName */, string>()

  /**
   * `urls` is where a store can be for every file. The methods take others in
   * `stores`, those are tried first
   */
  constructor(urls: string[]) {
    this.urls = urls
  }

  /** The largest file that a store takes now, 0 without one */
  async largestInStore(stores: string[]): Promise<number> {
    let largest = 0
    const urls = await this.findStores(stores)
    for (const limits of await Promise.all(urls.map(askLimits))) {
      if (limits) largest = Math.max(largest, largestIn(limits.largest))
    }
    return largest
  }

  /** The largest file that this device can keep, 0 if it cannot at all */
  async largestHere(): Promise<number> {
    if (!canKeepLargeFiles) return 0
    const { quota = 0, usage = 0 } = await navigator.storage.estimate()
    return largestIn(quota - usage)
  }

  async seal(args: Calls["seal"]["args"], options?: CallOptions) {
    return await this.call("seal", args, options)
  }

  /** To the first store that has room */
  async upload(
    sealed: SealedFile,
    { fileId, stores }: { fileId: string; stores: string[] },
    options?: CallOptions
  ) {
    const found = await this.findPlace(sealed, stores)
    const urls = new Set(await this.findStores(stores))
    const isOnly = urls.size < 2
    // It keeps the file for longer
    if (found) urls.delete(found)
    const eraser = await eraserOf(sealed, fileId)
    let reason: unknown = new NoStoreError("No server keeps large files.")
    for (const url of found ? [found, ...urls] : urls) {
      const args = { sealed, url, eraser: eraser.hash, isOnly }
      try {
        await this.call("upload", args, options)
        this.places.set(await localName(sealed.key), url)
        return url
      } catch (e) {
        if (!hasNoStore(e)) throw e
        if (isAway(e)) this.answers.delete(url)
        reason = e
      }
    }
    throw reason
  }

  async load(sealed: SealedFile, stores: string[], options?: CallOptions) {
    await this.withPlace(sealed, stores, (place) =>
      this.call("load", { sealed, ...place }, options)
    )
  }

  async read(
    sealed: SealedFile,
    stores: string[],
    n: number
  ): Promise<ArrayBuffer> {
    return await this.withPlace(sealed, stores, (place) =>
      this.call("read", { sealed, ...place, n })
    )
  }

  /** Again from another store when the first one is gone or lost the file */
  private async withPlace<T>(
    sealed: SealedFile,
    stores: string[],
    act: (place: { url: string | undefined; isOnly: boolean }) => Promise<T>
  ): Promise<T> {
    const name = await localName(sealed.key)
    const urls = await this.findStores(stores)
    const isOnly = urls.length < 2
    let url = this.places.get(name)
    if (!url || !urls.includes(url)) {
      url = isOnly ? urls[0] : await this.findPlace(sealed, stores)
    }
    try {
      const result = await act({ url, isOnly })
      if (url) this.places.set(name, url)
      return result
    } catch (e) {
      this.places.delete(name)
      if (isOnly || !url || !(isGone(e) || isAway(e))) throw e
      if (isAway(e)) this.answers.delete(url)
      const other = await this.findPlace(sealed, stores)
      if (!other || other === url) throw new FileGoneError()
      return await act({ url: other, isOnly })
    }
  }

  async open(sealed: SealedFile): Promise<File> {
    return await this.call("open", { sealed })
  }

  async isComplete(file: Pick<SealedFile, "key" | "size">): Promise<boolean> {
    if (!canKeepLargeFiles) return false
    return await this.call("isComplete", file)
  }

  async missing(sealed: SealedFile): Promise<number[]> {
    return await this.call("missing", { sealed })
  }

  /** Encrypted, for another device */
  async piece(
    sealed: Pick<SealedFile, "key" | "size">,
    n: number
  ): Promise<Uint8Array> {
    return new Uint8Array(await this.call("piece", { sealed, n }))
  }

  /** Keeps one from another device, `false` if it is not of the file */
  async put(
    sealed: SealedFile,
    n: number,
    bytes: Uint8Array<ArrayBuffer>
  ): Promise<boolean> {
    return await this.call("put", { sealed, n, bytes })
  }

  /** `undefined` if no message on this device needs the file */
  async about(key: Uint8Array): Promise<KeptAbout | undefined> {
    return readKept()[await localName(key)]
  }

  /** Remembers that a message needs it, the rest goes at the next start */
  async keep(
    sealed: SealedFile,
    fileId: string,
    { title, isMine, store, usedAt = Date.now() }: Omit<KeptAbout, "size">
  ) {
    const name = await localName(sealed.key)
    const id = await storeId(sealed)
    const kept = readKept()
    const file = (kept[name] ??= { size: sealed.size, ids: [] })
    file.storeId = id
    if (!file.ids.includes(fileId)) file.ids.push(fileId)
    file.title = title
    if (isMine) file.isMine = true
    if (store) file.store = store
    file.usedAt = Math.max(file.usedAt ?? 0, usedAt)
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept))
  }

  /** Frees the place, unless another message has the same file */
  async forget({ key }: SealedFile, fileId: string) {
    const name = await localName(key)
    const kept = readKept()
    const file = kept[name]
    if (!file) return
    file.ids = file.ids.filter((id) => id !== fileId)
    if (file.ids.length === 0) delete kept[name]
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept))
    if (file.ids.length === 0) await this.call("remove", { name })
  }

  /**
   * When the server deletes a file of `list`, `undefined` if it is not known to
   * have all of it
   */
  async keptUntil({ storeId, store }: KeptFile): Promise<number | undefined> {
    if (!storeId) return undefined
    for (const url of await this.findStores(store ? [store] : [])) {
      const until = await askUntil(url, storeId).catch(() => undefined)
      if (until) return until
    }
    return undefined
  }

  /** What messages have on this device, not what is being sent now */
  async list(): Promise<KeptFile[]> {
    const sizes = await folderSizes(FOLDER)
    const files: KeptFile[] = []
    for (const [name, about] of Object.entries(readKept())) {
      const size = sizes.get(name)
      if (size !== undefined) files.push({ ...about, name, size })
    }
    return files
  }

  /** You did not want them here, so they do not come back by themselves */
  setUnwanted(fileIds: string[], isUnwanted: boolean) {
    const unwanted = new Set(readUnwanted())
    for (const id of fileIds) {
      unwanted.delete(id)
      if (isUnwanted) unwanted.add(id)
    }
    const newest = [...unwanted].slice(-MAX_UNWANTED)
    localStorage.setItem(UNWANTED_KEY, JSON.stringify(newest))
  }

  isUnwanted(fileId: string): boolean {
    return readUnwanted().includes(fileId)
  }

  /** Copies of opened files, they go at the next start */
  async temporarySize(): Promise<number> {
    let total = 0
    for (const size of (await folderSizes(TEMPORARY)).values()) total += size
    return total
  }

  /** Only from this device, whichever messages have it */
  async remove({ name }: KeptFile) {
    await this.call("remove", { name })
    const kept = readKept()
    delete kept[name]
    localStorage.setItem(KEPT_KEY, JSON.stringify(kept))
  }

  /** Deletes what the last run left: files that were not sent, open copies */
  async tidy() {
    await deleteTemporaryFiles()
    await deleteOtherFiles(new Set(Object.keys(readKept())))
  }

  /** Whether a store has all of it */
  async isInStore(sealed: SealedFile, stores: string[]): Promise<boolean> {
    return (await this.findPlace(sealed, stores)) !== undefined
  }

  /**
   * When the last store deletes it, `undefined` if none has all of it. Throws
   * when one that could have it does not answer
   */
  async storedUntil(
    sealed: SealedFile,
    stores: string[]
  ): Promise<number | undefined> {
    const urls = await this.findStores(stores)
    const id = await storeId(sealed)
    const answers = await Promise.allSettled(
      urls.map((url) => askUntil(url, id))
    )
    // Of its own addresses only one has to have a store
    let isUnknown =
      stores.some((url) => !urls.includes(url)) ||
      !this.urls.some((url) => urls.includes(url))
    let latest: number | undefined
    for (const answer of answers) {
      if (answer.status === "rejected") isUnknown = true
      else if (answer.value) latest = Math.max(latest ?? 0, answer.value)
    }
    if (latest === undefined && isUnknown) {
      throw new Error("The server does not answer.")
    }
    return latest
  }

  /** Others can still have it on their devices */
  async erase(sealed: SealedFile, fileId: string, stores: string[]) {
    const { secret } = await eraserOf(sealed, fileId)
    const id = await storeId(sealed)
    await Promise.allSettled(
      (await this.findStores(stores)).map((url) =>
        fetch(`${url}/${id}`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${secret}` },
        })
      )
    )
  }

  private allUrls(stores: string[]): string[] {
    return canKeepLargeFiles ? [...new Set([...stores, ...this.urls])] : []
  }

  /** Those that answer, in their order */
  private async findStores(stores: string[]): Promise<string[]> {
    const urls = this.allUrls(stores)
    const areThere = await Promise.all(urls.map((url) => this.answersAt(url)))
    return urls.filter((_, i) => areThere[i])
  }

  private async answersAt(url: string): Promise<boolean> {
    let answer = this.answers.get(url)
    if (!answer) {
      answer = askLimits(url).then((limits) => limits !== undefined)
      this.answers.set(url, answer)
      const forget = () => this.answers.delete(url)
      answer.then((isThere) => {
        if (isThere) return
        // Maybe only this device was offline
        if (navigator.onLine) setTimeout(forget, ASK_AGAIN_MS)
        else forget()
      })
    }
    return await answer
  }

  /** The first store that has all of the file */
  private async findPlace(
    sealed: SealedFile,
    stores: string[]
  ): Promise<string | undefined> {
    const urls = await this.findStores(stores)
    const id = await storeId(sealed)
    const untils = await Promise.all(
      urls.map((url) => askUntil(url, id).catch(() => undefined))
    )
    return urls.find((_, i) => untils[i] !== undefined)
  }

  private async call<Name extends keyof Calls>(
    name: Name,
    args: Calls[Name]["args"],
    { signal, onProgress }: CallOptions = {}
  ): Promise<Calls[Name]["result"]> {
    signal?.throwIfAborted()
    const worker = (this.worker ??= this.start())
    const id = ++this.lastId
    const abort = () => {
      worker.postMessage({ id, isAborted: true } satisfies Request)
    }
    signal?.addEventListener("abort", abort)
    try {
      return await new Promise((resolve, reject) => {
        this.waiting.set(id, { resolve, reject, onProgress })
        worker.postMessage({ id, name, args } as Request)
      })
    } finally {
      this.waiting.delete(id)
      signal?.removeEventListener("abort", abort)
    }
  }

  private start(): Worker {
    // Vite finds the worker only by the address written in the call
    const worker = new Worker(new URL("./worker.ts", import.meta.url), {
      type: "module",
    })
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      const call = this.waiting.get(data.id)
      if (!call) return
      if ("progress" in data) call.onProgress?.(data.progress)
      else if ("error" in data) {
        const error = new Error(data.error.message)
        error.name = data.error.name
        call.reject(error)
      } else call.resolve(data.result as never)
    }
    worker.onerror = ({ message }) => {
      for (const call of this.waiting.values()) call.reject(new Error(message))
      this.worker = undefined
    }
    return worker
  }
}

// MARK: The store, see file-store.js

/** After a store did not answer */
const ASK_AGAIN_MS = 30_000

export interface StoreLimits {
  largest: number /* bytes */
  free: number /* bytes */
}

/** `undefined` if there is no store */
export async function askLimits(url: string): Promise<StoreLimits | undefined> {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
    const limits = await response.json()
    return typeof limits.largest === "number" ? limits : undefined
  } catch {
    // Most relays have none
    return undefined
  }
}

/** `undefined` if it does not have all of the file */
async function askUntil(url: string, id: string): Promise<number | undefined> {
  const response = await fetch(`${url}/${id}/about`, {
    signal: AbortSignal.timeout(10_000),
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`The server said ${response.status}`)
  const { until, missing } = await response.json()
  return missing.length === 0 ? until : undefined
}
