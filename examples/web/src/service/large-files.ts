import type { DocHandle } from "zerno-core"

import {
  isGone,
  type KeptFile,
  type SealedFiles,
} from "../lib/sealed-files/sealed-files.js"
import type { ZernoChannel } from "./channels.js"
import type { ChannelContent, ContentService } from "./contents.js"
import type { FileService, ZernoLargeFile } from "./files.js"

export type { KeptFile }

export type LargeFileState =
  | { status: "waiting" }
  /** `part` is from 0 to 1 */
  | { status: "loading"; part: number }
  /** The server lost it, so whoever has it is asked to bring it back */
  | { status: "asked" }
  | { status: "loaded" }

const WAITING: LargeFileState = { status: "waiting" }
const LOADED: LargeFileState = { status: "loaded" }

const ASK_AGAIN_MS = 10_000
const WANTED_MS = 7 * 24 * 60 * 60_000
/** So that not everyone who has it brings it back at once */
const MAX_DELAY_MS = 8000

/** Files whose pieces are in a store, and what this device has of them */
export class LargeFileService {
  private readonly files: FileService
  private readonly contents: ContentService
  private readonly sealed: SealedFiles

  private readonly states = new Map<string /* ZernoFile.id */, LargeFileState>()
  private readonly loading = new Map<
    string /* ZernoFile.id */,
    { controller: AbortController; done: Promise<void> }
  >()
  private readonly returning = new Set<string /* ZernoFile.id */>()
  private readonly listeners = new Set<() => void>()

  constructor(
    files: FileService,
    contents: ContentService,
    sealed: SealedFiles
  ) {
    this.files = files
    this.contents = contents
    this.sealed = sealed
  }

  state(file: ZernoLargeFile): LargeFileState {
    return this.states.get(file.id) ?? WAITING
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  /** Finds out whether all of it is on this device */
  async check(file: ZernoLargeFile): Promise<boolean> {
    const isLoaded = await this.sealed.isComplete(file)
    if (isLoaded) this.setState(file.id, LOADED)
    return isLoaded
  }

  /**
   * Brings the file to this device, goes on where it stopped. If the server
   * lost it, asks in `channel` and waits for somebody who has it
   */
  async load(
    file: ZernoLargeFile,
    from?: { channel: DocHandle<ZernoChannel>; account: string }
  ): Promise<void> {
    let loading = this.loading.get(file.id)
    if (!loading) {
      const controller = new AbortController()
      const done = this.bring(file, controller.signal, from)
      loading = { controller, done }
      this.loading.set(file.id, loading)
      done.catch(() => {}).finally(() => this.loading.delete(file.id))
    }
    await loading.done
  }

  /** What came already stays for the next time */
  stop(file: ZernoLargeFile) {
    this.loading.get(file.id)?.controller.abort()
  }

  /** The whole file, once it is loaded */
  async open(file: ZernoLargeFile): Promise<File> {
    return await this.sealed.open(await this.files.sealedOf(file))
  }

  /** For a player that does not wait for all of it */
  async reader(
    file: ZernoLargeFile
  ): Promise<(n: number) => Promise<ArrayBuffer>> {
    const sealed = await this.files.sealedOf(file)
    await this.sealed.keep(sealed, file.id)
    return (n) => this.sealed.read(sealed, n)
  }

  /** Whether it can be loaded or played now */
  async isAvailable(file: ZernoLargeFile): Promise<boolean> {
    if (await this.sealed.isComplete(file)) return true
    return await this.sealed.isInStore(await this.files.sealedOf(file))
  }

  /** What of them is on this device */
  async list(): Promise<KeptFile[]> {
    return await this.sealed.list()
  }

  async temporarySize(): Promise<number> {
    return await this.sealed.temporarySize()
  }

  /**
   * When the server deletes it, `undefined` if it has already. Throws when the
   * server cannot be asked
   */
  async storedUntil(file: ZernoLargeFile): Promise<number | undefined> {
    return await this.sealed.storedUntil(await this.files.sealedOf(file))
  }

  /** Only from this device: the messages stay and it can be loaded again */
  async remove(kept: KeptFile) {
    for (const id of kept.ids) {
      const loading = this.loading.get(id)
      loading?.controller.abort()
      await loading?.done.catch(() => {})
    }
    await this.sealed.remove(kept)
    for (const id of kept.ids) this.setState(id, WAITING)
  }

  /** Brings back what others in a channel ask for and this device has */
  async returnWanted(wanted: ChannelContent["wanted"]) {
    for (const files of Object.values(wanted)) {
      for (const [id, { list, key, size, at }] of Object.entries(files)) {
        if (at < Date.now() - WANTED_MS || this.returning.has(id)) continue
        if (!(await this.sealed.isComplete({ key, size }))) continue
        this.returning.add(id)
        try {
          await new Promise((resolve) =>
            setTimeout(resolve, Math.random() * MAX_DELAY_MS)
          )
          const file = { id, list, key, size, name: "", type: "" }
          const sealed = await this.files.sealedOf(file)
          if (await this.sealed.isInStore(sealed)) continue
          await this.sealed.upload(sealed, id)
        } finally {
          this.returning.delete(id)
        }
      }
    }
  }

  /** Once at the start, before anything is sent */
  async tidy() {
    await this.sealed.tidy()
  }

  private setState(id: string, state: LargeFileState) {
    this.states.set(id, state)
    for (const listener of this.listeners) listener()
  }

  private async bring(
    file: ZernoLargeFile,
    signal: AbortSignal,
    from?: { channel: DocHandle<ZernoChannel>; account: string }
  ) {
    const { id, size } = file
    this.setState(id, { status: "loading", part: 0 })
    try {
      const sealed = await this.files.sealedOf(file)
      await this.sealed.keep(sealed, id)
      const onProgress = (bytes: number) =>
        this.setState(id, { status: "loading", part: bytes / size })
      while (!(await this.sealed.isComplete(file))) {
        try {
          await this.sealed.load(sealed, { signal, onProgress })
        } catch (e) {
          if (!isGone(e) || !from) throw e
          this.setState(id, { status: "asked" })
          await this.want(file, from)
          do await sleep(ASK_AGAIN_MS, signal)
          while (!(await this.sealed.isInStore(sealed).catch(() => false)))
        }
      }
      this.setState(id, LOADED)
      if (from) await this.unwant(file, from)
    } catch (e) {
      this.setState(id, WAITING)
      if (signal.aborted && from) await this.unwant(file, from)
      throw e
    }
  }

  private async want(
    { id, list, key, size }: ZernoLargeFile,
    from: { channel: DocHandle<ZernoChannel>; account: string }
  ) {
    const index = await this.contents.index(from.channel, from.account)
    const now = Date.now()
    await index.change((d) => {
      d.wanted ??= {}
      for (const [other, { at }] of Object.entries(d.wanted)) {
        if (at < now - WANTED_MS) delete d.wanted[other]
      }
      // An object of one document cannot be put into another
      d.wanted[id] = { list, key: key.slice(), size, at: now }
    })
  }

  private async unwant(
    { id }: ZernoLargeFile,
    from: { channel: DocHandle<ZernoChannel>; account: string }
  ) {
    const index = await this.contents.index(from.channel, from.account)
    if (!index.fullDoc().wanted?.[id]) return
    await index.change((d) => {
      delete d.wanted?.[id]
    })
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const timer = setTimeout(resolve, ms)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}
