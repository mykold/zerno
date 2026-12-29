import type { DocHandle, Zerno } from "zerno-core"

import {
  FileGoneError,
  isGone,
  type KeptFile,
  type SealedFiles,
} from "../lib/sealed-files/sealed-files.js"
import type { SealedFile } from "../lib/sealed-files/sealed-file.js"
import type { ZernoChannel } from "./channels.js"
import type { ChannelContent, ContentService } from "./contents.js"
import { FileExchange, mayGive, type Decide } from "./file-exchange.js"
import type { FileStoreService } from "./file-stores.js"
import type { FileService, ZernoLargeFile } from "./files.js"

export type { KeptFile }

export type LargeFileState =
  | { status: "waiting" }
  /** `part` is from 0 to 1 */
  | { status: "loading"; part: number }
  /** The server does not have it, so whoever does is asked for it */
  | { status: "asked" }
  | { status: "loaded" }

const WAITING: LargeFileState = { status: "waiting" }
const LOADED: LargeFileState = { status: "loaded" }

const ASK_AGAIN_MS = 10_000
const WANTED_MS = 7 * 24 * 60 * 60_000
/** How long to look for somebody who is there before it is written down */
const WANT_AFTER_MS = 6000
const MAX_RETURNS = 3
/** What stays free on the disk when files are loaded without a tap */
const RESERVE = 1024 ** 3
const UNUSED_MS = 14 * 24 * 60 * 60_000
/** Time to load it again after it is removed here */
const STORED_FOR_MS = 3 * 24 * 60 * 60_000
/** So that not everyone who has it brings it back at once */
const MAX_DELAY_MS = 8000

/** The channel with the message, there others are asked for the file */
export interface FileSource {
  channel: DocHandle<ZernoChannel>
  account: string
}

interface BringOptions {
  from?: FileSource
  /** Nobody waits for it: gives up when nobody who is online has it */
  isQuiet: boolean
  usedAt: number /* ms */
}

/**
 * Files that are too large for a document: from a store, or from somebody who
 * has them and is online
 */
export class LargeFileService {
  private readonly files: FileService
  private readonly contents: ContentService
  private readonly sealed: SealedFiles
  private readonly stores: FileStoreService
  private readonly exchange: FileExchange
  /** The channel for what you save: only your devices hear each other there */
  private own?: FileSource

  private readonly states = new Map<string /* ZernoFile.id */, LargeFileState>()
  private readonly loading = new Map<
    string /* ZernoFile.id */,
    { controller: AbortController; done: Promise<void>; isQuiet: boolean }
  >()
  private readonly returning = new Set<string /* ZernoFile.id */>()
  private readonly returned = new Map<string /* ZernoFile.id */, number>()
  private readonly listeners = new Set<() => void>()
  /** How much all of them can take on this device */
  private limit = Infinity /* bytes */
  private savesSpace = false
  private keeping: Promise<void> = Promise.resolve()

  constructor(
    zerno: Zerno,
    files: FileService,
    contents: ContentService,
    sealed: SealedFiles,
    stores: FileStoreService,
    allowsDirect: () => boolean
  ) {
    this.files = files
    this.contents = contents
    this.sealed = sealed
    this.stores = stores
    this.exchange = new FileExchange(
      zerno,
      sealed,
      allowsDirect,
      async (device) => {
        if (!this.own) return false
        const devices = await zerno.accounts.devices(this.own.account)
        return devices.includes(device)
      }
    )
  }

  state(file: ZernoLargeFile): LargeFileState {
    return this.states.get(file.id) ?? WAITING
  }

  /** Changes when one gets here or goes */
  countLoaded(): number {
    let count = 0
    for (const { status } of this.states.values()) {
      if (status === "loaded") count++
    }
    return count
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
   * does not have it, asks in the channel and waits for somebody who does
   */
  async load(file: ZernoLargeFile, from?: FileSource): Promise<void> {
    this.sealed.setUnwanted([file.id], false)
    const loading = this.loading.get(file.id)
    if (loading?.isQuiet) {
      loading.controller.abort()
      await loading.done.catch(() => {})
    } else if (loading) return await loading.done

    await this.makeRoom(file, Date.now())
    // Opening it takes as much again
    await this.saveSpace(file.size * 2)
    await this.start(file, { from, isQuiet: false, usedAt: Date.now() })
  }

  /** What came already stays for the next time */
  stop(file: ZernoLargeFile) {
    const loading = this.loading.get(file.id)
    if (loading?.isQuiet) this.sealed.setUnwanted([file.id], true)
    loading?.controller.abort()
  }

  private async start(file: ZernoLargeFile, options: BringOptions) {
    // Two taps at once
    const before = this.loading.get(file.id)
    if (before) return await before.done
    const controller = new AbortController()
    const done = this.bring(file, controller.signal, options)
    const { isQuiet } = options
    this.loading.set(file.id, { controller, done, isQuiet })
    try {
      await done
    } finally {
      this.loading.delete(file.id)
    }
  }

  // MARK: Keeping

  setLimit(bytes: number) {
    this.limit = bytes
  }

  setOwn(own: FileSource | undefined) {
    this.own = own
  }

  setSavesSpace(savesSpace: boolean) {
    this.savesSpace = savesSpace
  }

  /**
   * Removes what was not opened for two weeks and the server still has. With
   * `needed` also newer ones, until there is so much room
   */
  async saveSpace(needed = 0 /* bytes */) {
    if (!this.savesSpace) return
    const now = Date.now()
    for (const kept of (await this.toRemove(0, now)).files) {
      const isUnused = (kept.usedAt ?? 0) < now - UNUSED_MS
      if (!isUnused && (await this.sealed.largestHere()) >= needed) return
      const until = await this.sealed.keptUntil(kept)
      if (until && until > now + STORED_FOR_MS) await this.drop(kept)
    }
  }

  /** What would have to go for a smaller limit, the oldest first */
  async overLimit(bytes: number): Promise<KeptFile[]> {
    return (await this.toRemove(bytes, Infinity)).files
  }

  /**
   * Loads what is not here without a tap, one after another. Whoever has it is
   * not asked, and nothing newer goes to make room for it
   */
  async keepAll(
    files: { file: ZernoLargeFile; createdAt: number }[],
    from: FileSource,
    signal: AbortSignal
  ): Promise<void> {
    const before = this.keeping
    const run = async () => {
      await before
      for (const { file, createdAt } of files) {
        if (signal.aborted) return
        try {
          await this.keepOne(file, createdAt, from)
        } catch (e) {
          const { name } = e as Error
          if (name === "AbortError" || isGone(e)) continue
          console.warn(`Could not keep ${file.name}`, e)
        }
      }
    }
    this.keeping = run()
    await this.keeping
  }

  private async keepOne(
    file: ZernoLargeFile,
    createdAt: number,
    from: FileSource
  ) {
    if (this.loading.has(file.id) || this.sealed.isUnwanted(file.id)) return
    if (await this.sealed.isComplete(file)) return
    if ((await this.sealed.largestHere()) < file.size + RESERVE) return
    if (!(await this.makeRoom(file, createdAt, true))) return
    await this.start(file, { from, isQuiet: true, usedAt: createdAt })
  }

  /** `false` if there is not enough of what was last needed before `usedAt` */
  private async makeRoom(
    { id, size }: ZernoLargeFile,
    usedAt: number,
    onlyIfFits = false
  ): Promise<boolean> {
    if (this.limit === Infinity) return true
    const { files, fits } = await this.toRemove(this.limit - size, usedAt, id)
    if (onlyIfFits && !fits) return false
    for (const kept of files) await this.drop(kept)
    return fits
  }

  /** What you sent stays, maybe nobody else has it */
  private async toRemove(limit: number, usedAt: number, exceptId?: string) {
    let total = 0
    const old: KeptFile[] = []
    for (const kept of await this.sealed.list()) {
      if (exceptId && kept.ids.includes(exceptId)) continue
      total += kept.size
      const isLoading = kept.ids.some((id) => this.loading.has(id))
      if (kept.isMine || isLoading || (kept.usedAt ?? 0) >= usedAt) continue
      old.push(kept)
    }
    old.sort((a, b) => (a.usedAt ?? 0) - (b.usedAt ?? 0))
    const files: KeptFile[] = []
    for (const kept of old) {
      if (total <= limit) break
      files.push(kept)
      total -= kept.size
    }
    return { files, fits: total <= limit }
  }

  private async drop(kept: KeptFile) {
    await this.sealed.remove(kept)
    for (const id of kept.ids) this.setState(id, WAITING)
  }

  // MARK: Reading

  /** The whole file, once it is loaded */
  async open(file: ZernoLargeFile): Promise<File> {
    const sealed = await this.files.sealedOf(file)
    // It was needed now, so it stays for longer
    await this.sealed.keep(sealed, file.id, { title: file.name })
    return await this.sealed.open(sealed)
  }

  /** For a player that does not wait for all of it */
  async reader(
    file: ZernoLargeFile,
    from?: FileSource
  ): Promise<(n: number) => Promise<ArrayBuffer>> {
    const sealed = await this.files.sealedOf(file)
    this.sealed.setUnwanted([file.id], false)
    await this.makeRoom(file, Date.now())
    await this.sealed.keep(sealed, file.id, { title: file.name })
    const stores = this.stores.of(from?.channel)
    return async (n) => {
      try {
        return await this.sealed.read(sealed, stores, n)
      } catch (e) {
        const liveKey = from?.channel.fullDoc().live?.key
        if (!isGone(e) || !liveKey) throw e
        await this.exchange.piece(sealed, liveKey, n)
        return await this.sealed.read(sealed, stores, n)
      }
    }
  }

  /** Whether it can be loaded or played now */
  async isAvailable(
    file: ZernoLargeFile,
    channel?: DocHandle<ZernoChannel>
  ): Promise<boolean> {
    if (this.exchange.isGiven(file)) return true
    if (await this.sealed.isComplete(file)) return true
    return await this.isInStore(file, channel)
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
  async storedUntil(
    file: ZernoLargeFile,
    channel?: DocHandle<ZernoChannel>
  ): Promise<number | undefined> {
    const sealed = await this.files.sealedOf(file)
    return await this.sealed.storedUntil(sealed, this.stores.of(channel))
  }

  /** Only from this device: the messages stay and it can be loaded again */
  async remove(kept: KeptFile) {
    for (const id of kept.ids) {
      const loading = this.loading.get(id)
      loading?.controller.abort()
      await loading?.done.catch(() => {})
    }
    this.sealed.setUnwanted(kept.ids, true)
    await this.drop(kept)
  }

  /** Whether others can load it while everyone who has it is away */
  async isInStore(
    file: ZernoLargeFile,
    channel?: DocHandle<ZernoChannel>
  ): Promise<boolean> {
    const sealed = await this.files.sealedOf(file)
    return await this.sealed.isInStore(sealed, this.stores.of(channel))
  }

  /** Gives files to whoever asks in the channel, until it is stopped */
  give(channel: DocHandle<ZernoChannel>, decide: Decide): () => void {
    let liveKey: string | undefined
    let stop = () => {}
    const listen = () => {
      const next = channel.fullDoc().live?.key
      if (next === liveKey) return
      stop()
      liveKey = next
      const isOwn = () => this.own?.channel.url === channel.url
      stop = next ? this.exchange.listen(next, decide, isOwn) : () => {}
    }
    listen()
    channel.on("change", listen)
    return () => {
      channel.removeListener("change", listen)
      stop()
    }
  }

  /**
   * Brings back to the store what others in a channel ask for and this device
   * has
   */
  async returnWanted(
    channel: DocHandle<ZernoChannel>,
    wanted: ChannelContent["wanted"],
    decide: Decide
  ) {
    if (Object.keys(wanted).length === 0) return
    const stores = this.stores.of(channel)
    if ((await this.sealed.largestInStore(stores)) === 0) return
    for (const [device, files] of Object.entries(wanted)) {
      for (const [id, { list, key, size, at }] of Object.entries(files)) {
        if (at < Date.now() - WANTED_MS || this.returning.has(id)) continue
        const about = await this.sealed.about(key)
        if (!about || about.size !== size) continue
        if (!(await this.sealed.isComplete({ key, size }))) continue
        const times = this.returned.get(id) ?? 0
        if (times >= MAX_RETURNS || this.returning.has(id)) continue
        this.returning.add(id)
        try {
          await new Promise((resolve) =>
            setTimeout(resolve, Math.random() * MAX_DELAY_MS)
          )
          const file = { id, list, key, size, name: "", type: "" }
          const sealed = await this.files.sealedOf(file)
          if (await this.sealed.isInStore(sealed, stores)) continue
          if (!(await mayGive(about, device, decide))) continue
          this.returned.set(id, times + 1)
          await this.sealed.upload(sealed, { fileId: id, stores })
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
    { from, isQuiet, usedAt }: BringOptions
  ) {
    const { id, size } = file
    this.setState(id, { status: "loading", part: 0 })
    try {
      const sealed = await this.files.sealedOf(file)
      await this.sealed.keep(sealed, id, { title: file.name, usedAt })
      const onProgress = (bytes: number) =>
        this.setState(id, { status: "loading", part: bytes / size })
      await this.bringDirectly(sealed, { signal, onProgress })
      while (!(await this.sealed.isComplete(file))) {
        try {
          const stores = this.stores.of(from?.channel)
          await this.sealed.load(sealed, stores, { signal, onProgress })
        } catch (e) {
          if (!isGone(e) || !from) throw e
          await this.borrow({
            file,
            sealed,
            from,
            isQuiet,
            signal,
            onProgress,
          })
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

  /** What another device of yours does not give comes as always */
  private async bringDirectly(
    sealed: SealedFile,
    options: { signal: AbortSignal; onProgress: (bytes: number) => void }
  ) {
    const ownKey = this.own?.channel.fullDoc().live?.key
    if (!ownKey) return
    try {
      await this.exchange.loadDirectly(sealed, ownKey, options)
    } catch (e) {
      if (!isGone(e)) throw e
    }
  }

  /** Until somebody gave all of it or the store has it again */
  private async borrow(args: {
    file: ZernoLargeFile
    sealed: SealedFile
    from: FileSource
    isQuiet: boolean
    signal: AbortSignal
    onProgress: (bytes: number) => void
  }) {
    const { file, sealed, from, isQuiet, onProgress } = args
    const stop = new AbortController()
    const signal = AbortSignal.any([args.signal, stop.signal])
    const { live } = from.channel.fullDoc()
    this.setState(file.id, { status: "asked" })

    const waits: Promise<void>[] = [
      this.waitForStore(sealed, from.channel, signal),
    ]
    if (live?.key) {
      const onGiver = (isThere: boolean) => {
        if (!isThere) this.setState(file.id, { status: "asked" })
      }
      const options = { signal, isQuiet, onProgress, onGiver }
      waits.push(this.exchange.load(sealed, live.key, options))
    }
    // For who has it and opens Zerno later
    let isWritten = false
    const timer = setInterval(() => {
      if (isWritten || this.exchange.isGiven(sealed)) return
      if (isQuiet) return stop.abort(new FileGoneError())
      isWritten = true
      this.want(file, from).catch(console.error)
    }, WANT_AFTER_MS)
    try {
      await Promise.race(waits)
    } finally {
      clearInterval(timer)
      stop.abort()
    }
  }

  private async waitForStore(
    sealed: SealedFile,
    channel: DocHandle<ZernoChannel>,
    signal: AbortSignal
  ) {
    do await sleep(ASK_AGAIN_MS, signal)
    while (!(await this.sealed.isInStore(sealed, this.stores.of(channel))))
  }

  private async want(
    { id, list, key, size }: ZernoLargeFile,
    from: FileSource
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

  private async unwant({ id }: ZernoLargeFile, from: FileSource) {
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
