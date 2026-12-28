import { fromHex, isSignalAddress, toHex } from "zerno-core"
import type { Signal, SignalChannel, Zerno } from "zerno-core"

import { canLinkDirectly, DirectLink } from "../lib/direct-link.js"
import {
  countPieces,
  pieceLength,
  SEALED_PIECE,
  type SealedFile,
} from "../lib/sealed-files/sealed-file.js"
import {
  FileGoneError,
  type KeptAbout,
  type SealedFiles,
} from "../lib/sealed-files/sealed-files.js"

// Pieces of large files from device to device. They go through the relay as
// signals: it stores nothing, cannot read them, and nobody sees the address of
// anybody else. Whoever wants a file asks in its channel and gets it at a
// random address, part by part, so what is lost is only asked for again.
// Between the devices of one person the parts can go past the relay, see
// `DirectLink`: then only the first words are signals

/** A signal holds up to 64 KB */
const PART = 60_000

const TICK_MS = 500
const ASK_EVERY_MS = 3000
/** The chat goes through the same socket, so not much waits in it at once */
const SLOW_MS = 1000
const QUICK_MS = 400
const LOST_MS = 4000
const MIN_PARTS = 2
const MAX_PARTS = 64
/** More overflow a direct link, and it waits for seconds after that */
const MAX_DIRECT_PARTS = 8
/** Whoever is silent for so long is gone, another one is taken */
const SILENT_MS = 10_000
const IDLE_MS = 20_000

/** Pieces that are kept in memory while their parts go */
const MAX_READ = 8

/** After that no device of yours has the file or can be reached directly */
const FIND_MS = 1500
const LINK_MS = 6000
const MAX_GIVEN_AT_ONCE = 3
/** How many times one device can take the same file in a day */
const MAX_TIMES = 3
const DAY_MS = 24 * 60 * 60_000

const HAVE = 1 // "I have it"
const TAKE = 2 // "I take it from ..."
const ASK = 3
const GIVE = 4
const BYE = 5 // "I have all of it"
const OFFER = 6 // For a direct link, from the one who takes
const ANSWER = 7
const HEAD = 6 /* bytes: the kind, the piece, the part */

/** What is said in the channel */
interface Wish {
  file: string /* ZernoFile.key, hex */
  address: string /* Signal address */
  key: string
  /** Nobody waits for it, so nobody is to be asked */
  isQuiet?: boolean
  /** Only past the relay, from a device of the same person */
  isDirect?: boolean
}

export interface FileRequest {
  device: string
  size: number
  /** Missing for a file from before 2026-12-29 */
  title?: string
  /** The other device keeps all files, nobody waits there */
  isQuiet: boolean
}

/** Whether the device gives a file that somebody else sent */
export type Decide = (request: FileRequest) => Promise<boolean>

function readWish(bytes: Uint8Array): Wish | undefined {
  try {
    const wish = JSON.parse(new TextDecoder().decode(bytes))
    const { file, address, key } = wish
    const areKeys = [file, key].every((v) => /^[0-9a-f]{64}$/.test(v))
    return areKeys && isSignalAddress(address)
      ? {
          file,
          address,
          key,
          isQuiet: wish.isQuiet === true,
          isDirect: wish.isDirect === true,
        }
      : undefined
  } catch {
    return undefined
  }
}

function frame(kind: number, n: number, part: number, bytes?: Uint8Array) {
  const frame = new Uint8Array(HEAD + (bytes?.length ?? 0))
  const view = new DataView(frame.buffer)
  view.setUint8(0, kind)
  view.setUint32(1, n)
  view.setUint8(5, part)
  if (bytes) frame.set(bytes, HEAD)
  return frame
}

function readFrame(bytes: Uint8Array) {
  if (bytes.length < HEAD) return { kind: bytes[0], n: 0, part: 0 }
  const view = new DataView(bytes.buffer, bytes.byteOffset)
  return { kind: bytes[0], n: view.getUint32(1), part: view.getUint8(5) }
}

function textFrame(kind: number, text: string): Uint8Array {
  return Uint8Array.of(kind, ...new TextEncoder().encode(text))
}

function readText(frame: Uint8Array): string {
  return new TextDecoder().decode(frame.subarray(1))
}

async function hash(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text)
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
}

/**
 * Where the members of a channel ask for files. It comes from the key of
 * `ZernoChannel.live`, so it moves too when someone is removed
 */
async function meetingPlace(liveKey: string) {
  for (let i = 0; ; i++) {
    const address = await hash(`files ${i} ${liveKey}`)
    if (!isSignalAddress(address)) continue
    return { address, key: await hash(`files key ${liveKey}`) }
  }
}

// MARK: TakenFile

interface Piece {
  bytes: Uint8Array<ArrayBuffer>
  asked: Set<number>
  here: Set<number>
}

class Waiting {
  users = 0
  resolve!: () => void
  reject!: (error: Error) => void
  readonly done = new Promise<void>((resolve, reject) => {
    this.resolve = resolve
    this.reject = reject
  })
}

interface TakenLink {
  to: string /* Device id */
  direct: DirectLink
  offer?: Uint8Array
}

/** A file that this device gets from another one, open while it is needed */
class TakenFile {
  private readonly zerno: Zerno
  private readonly files: SealedFiles
  private readonly sealed: SealedFile
  /** Of the channel, another one once someone is removed */
  liveKey: string
  isQuiet = false
  /** Whether a device is one of yours, only for a file that goes directly */
  private readonly isOwnDevice?: IsOwnDevice
  private link?: TakenLink
  onGiver?: (isThere: boolean) => void

  /** In the order they are needed */
  private readonly waiting = new Map<number, Waiting>()
  private readonly pieces = new Map<number, Piece>()
  /** On their way to the disk */
  private readonly written = new Set<number>()
  private readonly asked = new Map<string /* piece/part */, number /* ms */>()
  private atOnce = 4

  private channel?: { place: SignalChannel; file: SignalChannel; wish: Wish }
  private opening?: Promise<void>
  private timer?: ReturnType<typeof setInterval>
  giver?: string /* Device id */
  private readonly silent = new Map<string /* Device id */, number /* ms */>()
  /** What they gave was not the file */
  private readonly liars = new Set<string /* Device id */>()
  private heardAt = 0
  private wishedAt = 0
  private neededAt = 0

  constructor(
    zerno: Zerno,
    files: SealedFiles,
    sealed: SealedFile,
    liveKey: string,
    isOwnDevice?: IsOwnDevice
  ) {
    this.isOwnDevice = isOwnDevice
    this.zerno = zerno
    this.files = files
    this.sealed = sealed
    this.liveKey = liveKey
  }

  /** Whether somebody with the file answered */
  get isFound(): boolean {
    return this.link !== undefined || this.giver !== undefined
  }

  /** Resolves once the piece is on this device */
  async get(n: number, signal?: AbortSignal, isUrgent = false) {
    signal?.throwIfAborted()
    let waiting = this.waiting.get(n)
    if (!waiting) {
      waiting = new Waiting()
      // There may be nobody any more who waits
      waiting.done.catch(() => {})
      this.waiting.set(n, waiting)
    }
    if (isUrgent) {
      const others = [...this.waiting].filter(([other]) => other !== n)
      this.waiting.clear()
      this.waiting.set(n, waiting)
      for (const [other, entry] of others) this.waiting.set(other, entry)
    }
    waiting.users++
    this.open()
    this.fill()

    let stop = () => {}
    const stopped = new Promise<never>((_, reject) => {
      stop = () => reject(signal!.reason)
    })
    signal?.addEventListener("abort", stop)
    try {
      await Promise.race([waiting.done, stopped])
    } finally {
      signal?.removeEventListener("abort", stop)
      waiting.users--
      if (waiting.users === 0 && this.waiting.get(n) === waiting) this.drop(n)
    }
  }

  private drop(n: number) {
    this.waiting.delete(n)
    this.forget(n)
  }

  private forget(n: number) {
    for (const part of this.pieces.get(n)?.asked ?? []) {
      this.asked.delete(`${n}/${part}`)
    }
    this.pieces.delete(n)
  }

  private open() {
    this.neededAt = Date.now()
    if (this.channel || this.opening) return
    this.opening = (async () => {
      const { signals } = this.zerno
      const { address, key } = await meetingPlace(this.liveKey)
      const wish: Wish = {
        file: toHex(this.sealed.key),
        address: signals.address(),
        key: signals.key(),
      }
      this.channel = {
        place: signals.open(address, undefined, key),
        file: signals.open(wish.address, (s) => this.hear(s), wish.key),
        wish,
      }
      this.wishedAt = 0
      this.timer = setInterval(() => this.tick(), TICK_MS)
      this.tick()
    })()
    this.opening
      .catch((e) => {
        for (const { reject } of this.waiting.values()) reject(e)
      })
      .finally(() => (this.opening = undefined))
  }

  /** So that the other side can give to somebody else */
  finish() {
    if (this.waiting.size === 0) this.leave()
  }

  leave() {
    if (!this.channel) return
    this.send(Uint8Array.of(BYE))
    this.close()
  }

  private close() {
    clearInterval(this.timer)
    this.setGiver(undefined)
    this.link?.direct.close()
    this.channel?.place.close().catch(console.warn)
    this.channel?.file.close().catch(console.warn)
    this.channel = undefined
  }

  private setGiver(giver: string | undefined) {
    if (giver === this.giver) return
    this.giver = giver
    this.asked.clear()
    for (const { asked, here } of this.pieces.values()) {
      for (const part of asked) if (!here.has(part)) asked.delete(part)
    }
    this.onGiver?.(giver !== undefined)
  }

  private send(bytes: Uint8Array) {
    this.channel?.file.send(bytes).catch(console.warn)
  }

  private tick() {
    const now = Date.now()
    if (this.waiting.size > 0) this.neededAt = now
    else if (now - this.neededAt > IDLE_MS) return this.close()

    if (this.giver) {
      for (const [id, at] of this.asked) {
        if (now - at < LOST_MS) continue
        const [n, part] = id.split("/").map(Number)
        this.asked.delete(id)
        this.pieces.get(n)?.asked.delete(part)
        this.atOnce = Math.max(MIN_PARTS, Math.floor(this.atOnce / 2))
      }
      if (this.waiting.size > 0 && now - this.heardAt > SILENT_MS) {
        this.silent.set(this.giver, now)
        this.setGiver(undefined)
      }
    }
    if (!this.giver && this.waiting.size > 0) {
      // Any of the first words can be lost
      if (this.link) return void this.sendOffer(this.link).catch(console.warn)
      if (now - this.wishedAt < ASK_EVERY_MS) return
      this.wishedAt = now
      const { place } = this.channel!
      const wish: Wish = {
        ...this.channel!.wish,
        isQuiet: this.isQuiet,
        isDirect: this.isOwnDevice !== undefined,
      }
      const bytes = new TextEncoder().encode(JSON.stringify(wish))
      place.send(bytes).catch(console.warn)
      return
    }
    this.fill()
  }

  private hear({ sender, bytes }: Signal) {
    const { kind, n, part } = readFrame(bytes)
    if (kind === HAVE) {
      if (this.giver && this.giver !== sender) return
      if (this.liars.has(sender)) return
      const silentAt = this.silent.get(sender) ?? 0
      if (Date.now() - silentAt < SILENT_MS) return
      if (this.isOwnDevice) {
        this.connect(sender, this.isOwnDevice).catch((e) => {
          console.warn("Could not connect directly", e)
          this.link?.direct.close()
        })
        return
      }
      this.choose(sender).catch(console.warn)
      return
    }
    if (kind === ANSWER && sender === this.link?.to) {
      const { direct } = this.link
      direct.accept(readText(bytes)).catch((e) => {
        console.warn("Could not connect directly", e)
        direct.close()
      })
      return
    }
    if (kind !== GIVE || sender !== this.giver) return
    this.heardAt = Date.now()
    this.take(n, part, bytes.subarray(HEAD))
    this.fill()
  }

  /** Nothing is asked for before the link is open */
  private async connect(sender: string, isOwnDevice: IsOwnDevice) {
    if (this.link && this.link.to !== sender) return
    if (!this.link) {
      const direct = new DirectLink({
        onOpen: () => {
          this.heardAt = Date.now()
          this.setGiver(sender)
          this.fill()
        },
        onMessage: (bytes) => this.hear({ sender, bytes }),
        onClose: () => {
          if (this.link?.direct !== direct) return
          this.link = undefined
          this.setGiver(undefined)
        },
      })
      const link: TakenLink = { to: sender, direct }
      this.link = link
      // The offer has the address of this device
      if (!(await isOwnDevice(sender))) return direct.close()
      link.offer = textFrame(OFFER, await direct.offer())
    }
    await this.sendOffer(this.link)
  }

  private async sendOffer({ to, offer }: TakenLink) {
    if (!offer || !this.channel) return
    const { file } = this.channel
    await file.send(textFrame(TAKE, to))
    await file.send(offer)
  }

  private async choose(sender: string) {
    // It did not hear that it was taken, nor what was asked after that
    this.setGiver(undefined)
    // Signals that are sent at once can come in another order
    await this.channel?.file.send(textFrame(TAKE, sender))
    if (!this.channel || this.giver) return
    this.heardAt = Date.now()
    this.setGiver(sender)
    this.fill()
  }

  private take(n: number, part: number, bytes: Uint8Array) {
    const id = `${n}/${part}`
    const askedAt = this.asked.get(id)
    if (askedAt !== undefined) {
      this.asked.delete(id)
      const ms = Date.now() - askedAt
      const max = this.isOwnDevice ? MAX_DIRECT_PARTS : MAX_PARTS
      if (ms < QUICK_MS) this.atOnce = Math.min(max, this.atOnce + 1)
      else if (ms > SLOW_MS) this.atOnce = Math.max(MIN_PARTS, this.atOnce - 1)
    }
    const piece = this.pieces.get(n)
    const start = part * PART
    if (!piece || piece.here.has(part)) return
    if (bytes.length !== Math.min(PART, piece.bytes.length - start)) return
    piece.bytes.set(bytes, start)
    piece.here.add(part)
    if (piece.here.size * PART < piece.bytes.length) return
    this.pieces.delete(n)
    this.put(n, piece.bytes).catch(console.error)
  }

  private async put(n: number, bytes: Uint8Array<ArrayBuffer>) {
    const waiting = this.waiting.get(n)
    this.written.add(n)
    try {
      if (await this.files.put(this.sealed, n, bytes)) {
        this.waiting.delete(n)
        waiting?.resolve()
        return
      }
      if (this.giver) this.liars.add(this.giver)
      this.setGiver(undefined)
    } catch (e) {
      this.waiting.delete(n)
      waiting?.reject(e as Error)
    } finally {
      this.written.delete(n)
    }
  }

  /** Asks for as much as the connection carries without a queue */
  private fill() {
    if (!this.giver) return
    for (const n of this.waiting.keys()) {
      if (this.asked.size >= this.atOnce) return
      let piece = this.pieces.get(n)
      if (!piece) {
        if (this.written.has(n)) continue
        const length = pieceLength(this.sealed.size, n)
        const bytes = new Uint8Array(length)
        piece = { bytes, asked: new Set(), here: new Set() }
        this.pieces.set(n, piece)
      }
      for (let part = 0; part * PART < piece.bytes.length; part++) {
        if (piece.asked.has(part)) continue
        if (this.asked.size >= this.atOnce) return
        piece.asked.add(part)
        this.asked.set(`${n}/${part}`, Date.now())
        const ask = frame(ASK, n, part)
        if (this.link) this.link.direct.send(ask)
        else this.send(ask)
      }
    }
  }
}

// MARK: GivenFile

/** A file that another device gets from this one */
class GivenFile {
  private readonly channel: SignalChannel
  private readonly files: SealedFiles
  private readonly file: Pick<SealedFile, "key" | "size">
  private readonly me: string
  private readonly taker: string
  private readonly onSent: (bytes: number) => boolean
  private readonly onClose: () => void
  private readonly timer: ReturnType<typeof setInterval>
  private readonly read = new Map<number, Promise<Uint8Array>>()
  private readonly isDirect: boolean
  private link?: { direct: DirectLink; answer: Promise<Uint8Array> }
  private isTaken = false
  private heardAt = Date.now()

  constructor(args: {
    zerno: Zerno
    files: SealedFiles
    file: Pick<SealedFile, "key" | "size">
    wish: Wish
    taker: string
    /** `false` once it is enough */
    onSent: (bytes: number) => boolean
    onClose: () => void
  }) {
    const { zerno, wish } = args
    this.files = args.files
    this.file = args.file
    this.taker = args.taker
    this.isDirect = wish.isDirect === true
    this.me = zerno.identity.id
    this.onSent = args.onSent
    this.onClose = args.onClose
    this.channel = zerno.signals.open(
      wish.address,
      (signal) => this.hear(signal),
      wish.key
    )
    // The other side may hear it only once the relay knows this one
    this.timer = setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  /** Again, to one that lost the connection */
  offer() {
    this.isTaken = false
    this.heardAt = Date.now()
  }

  close() {
    clearInterval(this.timer)
    this.link?.direct.close()
    this.channel.close().catch(console.warn)
    this.onClose()
  }

  private tick() {
    const silentFor = Date.now() - this.heardAt
    if (silentFor > (this.isTaken ? IDLE_MS : SILENT_MS)) this.close()
    else if (!this.isTaken) {
      this.channel.send(Uint8Array.of(HAVE)).catch(console.warn)
    }
  }

  private hear({ sender, bytes }: Signal) {
    if (sender !== this.taker) return
    this.heardAt = Date.now()
    const { kind, n, part } = readFrame(bytes)
    if (kind === BYE) return this.close()
    if (kind === TAKE) {
      this.isTaken = readText(bytes) === this.me
      if (!this.isTaken) this.close()
    }
    if (kind === OFFER && this.isTaken && this.isDirect) {
      this.connect(readText(bytes)).catch((e) => {
        console.warn("Could not connect directly", e)
        this.close()
      })
    }
    if (kind === ASK && this.isTaken) {
      this.give(n, part).catch((e) => {
        console.warn("Could not give a file", e)
        this.close()
      })
    }
  }

  private async connect(offer: string) {
    if (!this.link) {
      const direct = new DirectLink({
        onMessage: (bytes) => this.hear({ sender: this.taker, bytes }),
        onClose: () => {
          if (this.link?.direct !== direct) return
          this.link = undefined
          this.close()
        },
      })
      const answer = direct.answer(offer).then((sdp) => textFrame(ANSWER, sdp))
      this.link = { direct, answer }
    }
    await this.channel.send(await this.link.answer)
  }

  private async give(n: number, part: number) {
    if (n >= countPieces(this.file.size)) return
    let piece = this.read.get(n)
    if (!piece) {
      piece = this.files.piece(this.file, n)
      this.read.set(n, piece)
      const [oldest] = this.read.keys()
      if (this.read.size > MAX_READ) this.read.delete(oldest)
    }
    const bytes = (await piece).subarray(part * PART, (part + 1) * PART)
    if (!this.onSent(bytes.length)) throw new Error("It was taken too often.")
    const given = frame(GIVE, n, part, bytes)
    if (this.isDirect) this.link?.direct.send(given)
    else await this.channel.send(given)
  }
}

// MARK: FileExchange

/** Whether the device is of this account */
export type IsOwnDevice = (device: string) => Promise<boolean>

/** What you sent goes without a question */
export async function mayGive(
  { isMine, size, title }: KeptAbout,
  device: string,
  decide: Decide,
  isQuiet = false
): Promise<boolean> {
  return isMine || (await decide({ device, size, title, isQuiet }))
}

/** Large files from device to device, while both are online */
export class FileExchange {
  private readonly zerno: Zerno
  private readonly files: SealedFiles
  private readonly allowsDirect: () => boolean
  private readonly isOwnDevice: IsOwnDevice
  private readonly taken = new Map<string /* ZernoFile.key */, TakenFile>()
  private readonly given = new Map<string /* Wish.address */, GivenFile>()
  private readonly sent = new Map<string, { bytes: number; since: number }>()

  constructor(
    zerno: Zerno,
    files: SealedFiles,
    allowsDirect: () => boolean,
    isOwnDevice: IsOwnDevice
  ) {
    this.zerno = zerno
    this.files = files
    this.allowsDirect = () => canLinkDirectly && allowsDirect()
    this.isOwnDevice = isOwnDevice
  }

  // MARK: Taking

  /**
   * From another device of yours past the relay. Throws when there is none that
   * has it or no way to it, what came stays
   */
  async loadDirectly(
    sealed: SealedFile,
    ownKey: string,
    options: { signal: AbortSignal; onProgress: (bytes: number) => void }
  ): Promise<void> {
    if (!this.allowsDirect()) throw new FileGoneError()
    const file = new TakenFile(
      this.zerno,
      this.files,
      sealed,
      ownKey,
      this.isOwnDevice
    )
    const stop = new AbortController()
    const since = Date.now()
    let hadGiver = false
    const timer = setInterval(() => {
      if (file.giver) hadGiver = true
      else {
        const limit = file.isFound ? LINK_MS : FIND_MS
        if (hadGiver || Date.now() - since > limit) {
          stop.abort(new FileGoneError())
        }
      }
    }, 100)
    try {
      const signal = AbortSignal.any([options.signal, stop.signal])
      await this.loadFrom(file, sealed, { ...options, signal })
    } finally {
      clearInterval(timer)
      file.leave()
    }
  }

  /** The pieces that are not here, goes on until all are or it is stopped */
  async load(
    sealed: SealedFile,
    liveKey: string,
    options: {
      signal: AbortSignal
      isQuiet: boolean
      onProgress: (bytes: number) => void
      onGiver: (isThere: boolean) => void
    }
  ): Promise<void> {
    const file = this.takenFile(sealed, liveKey)
    file.onGiver = options.onGiver
    file.isQuiet = options.isQuiet
    try {
      await this.loadFrom(file, sealed, options)
      file.finish()
    } finally {
      file.onGiver = undefined
    }
  }

  private async loadFrom(
    file: TakenFile,
    sealed: SealedFile,
    options: { signal: AbortSignal; onProgress: (bytes: number) => void }
  ) {
    const { signal, onProgress } = options
    const missing = await this.files.missing(sealed)
    let left = missing.length
    const tell = () =>
      onProgress(Math.max(0, sealed.size - left * SEALED_PIECE))
    if (file.giver) tell()
    await Promise.all(
      missing.map(async (n) => {
        await file.get(n, signal)
        left--
        tell()
      })
    )
  }

  /** One that is needed now, throws if nobody with the file is there */
  async piece(sealed: SealedFile, liveKey: string, n: number) {
    const file = this.takenFile(sealed, liveKey)
    file.isQuiet = false
    const stop = new AbortController()
    const timer = setInterval(() => {
      if (!file.giver) stop.abort(new FileGoneError())
    }, SILENT_MS)
    try {
      await file.get(n, stop.signal, true)
    } finally {
      clearInterval(timer)
    }
  }

  isGiven({ key }: Pick<SealedFile, "key">): boolean {
    return this.taken.get(toHex(key))?.giver !== undefined
  }

  private takenFile(sealed: SealedFile, liveKey: string): TakenFile {
    const id = toHex(sealed.key)
    let file = this.taken.get(id)
    if (!file) {
      file = new TakenFile(this.zerno, this.files, sealed, liveKey)
      this.taken.set(id, file)
    }
    file.liveKey = liveKey
    return file
  }

  // MARK: Giving

  /** Gives the others in a channel what they ask for, until it is stopped */
  listen(
    liveKey: string,
    decide: Decide,
    /** Whether only your devices hear it */
    isOwn: () => boolean
  ): () => void {
    let isStopped = false
    let channel: SignalChannel | undefined
    meetingPlace(liveKey)
      .then(({ address, key }) => {
        if (isStopped) return
        const hear = ({ sender, bytes }: Signal) => {
          const wish = readWish(bytes)
          if (!wish || (wish.isDirect && !isOwn())) return
          this.give(sender, wish, decide).catch(console.error)
        }
        channel = this.zerno.signals.open(address, hear, key)
      })
      .catch(console.error)
    return () => {
      isStopped = true
      channel?.close().catch(console.warn)
    }
  }

  private async give(taker: string, wish: Wish, decide: Decide) {
    const before = this.given.get(wish.address)
    if (before) return before.offer()
    const key = fromHex(wish.file)
    const about = await this.files.about(key)
    if (!about) return
    const { size } = about
    if (!(await this.files.isComplete({ key, size }))) return
    if (wish.isDirect) {
      if (!this.allowsDirect() || !(await this.isOwnDevice(taker))) return
    } else if (!(await mayGive(about, taker, decide, wish.isQuiet))) return
    if (this.given.has(wish.address)) return
    if (this.given.size >= MAX_GIVEN_AT_ONCE) return
    if (!this.count(taker, wish.file, size, 0)) return

    const given = new GivenFile({
      zerno: this.zerno,
      files: this.files,
      file: { key, size },
      wish,
      taker,
      onSent: (bytes) => this.count(taker, wish.file, size, bytes),
      onClose: () => this.given.delete(wish.address),
    })
    this.given.set(wish.address, given)
  }

  /** `false` once the device took it too often */
  private count(taker: string, file: string, size: number, bytes: number) {
    const id = `${taker} ${file}`
    let sent = this.sent.get(id)
    if (!sent || Date.now() - sent.since > DAY_MS) {
      sent = { bytes: 0, since: Date.now() }
      this.sent.set(id, sent)
    }
    sent.bytes += bytes
    return sent.bytes < size * MAX_TIMES
  }
}
