import { toHex } from "zerno-core"

import type { Answer, Calls, Request } from "./sealed-files"
import {
  countPieces,
  HASH,
  localName,
  PIECE,
  pieceLength,
  SEALED_PIECE,
  storeId,
  type SealedFile,
} from "./sealed-file"
import { FOLDER, TEMPORARY } from "./folders"

const AT_ONCE = 4
/** Read before the player asks for them */
const AHEAD = 3
const RETRY_MS = 1000
const MAX_RETRY_MS = 30_000
/** How often a store is asked again when there is another one */
const TRIES_WITH_OTHERS = 4
const REQUEST_TIMEOUT_MS = 60_000
const MAX_ROUNDS = 5
const MAX_TRIES = 20
const TRY_MS = 100

/** Only in a worker, so not in the types of the page */
interface AccessHandle {
  read(bytes: Uint8Array, options: { at: number }): number
  write(bytes: Uint8Array, options: { at: number }): number
  getSize(): number
  flush(): void
  close(): void
}

type Bytes = Uint8Array<ArrayBuffer>

class NamedError extends Error {
  constructor(name: string, message: string) {
    super(message)
    this.name = name
  }
}

const gone = () =>
  new NamedError("FileGoneError", "The server does not have it any more.")

async function folder(name: string): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory()
  return await root.getDirectoryHandle(name, { create: true })
}

async function openHandle(file: FileSystemFileHandle): Promise<AccessHandle> {
  return await (
    file as unknown as { createSyncAccessHandle(): Promise<AccessHandle> }
  ).createSyncAccessHandle()
}

// MARK: LocalFile

/** A byte for each piece that is here, then the pieces */
class LocalFile {
  private readonly handle: AccessHandle
  private readonly key: CryptoKey
  private readonly size: number
  private readonly here: Bytes

  private constructor(
    handle: AccessHandle,
    key: CryptoKey,
    size: number,
    here: Bytes
  ) {
    this.handle = handle
    this.key = key
    this.size = size
    this.here = here
  }

  static async open({ key, size }: Pick<SealedFile, "key" | "size">) {
    const files = await folder(FOLDER)
    const file = await files.getFileHandle(await localName(key), {
      create: true,
    })
    const usages: KeyUsage[] = ["encrypt", "decrypt"]
    const imported = await crypto.subtle.importKey(
      "raw",
      key as BufferSource,
      "AES-GCM",
      false,
      usages
    )
    const handle = await openHandle(file)
    const here = new Uint8Array(countPieces(size))
    if (handle.getSize() >= here.length) handle.read(here, { at: 0 })
    else handle.write(here, { at: 0 })
    return new LocalFile(handle, imported, size, here)
  }

  has(n: number): boolean {
    return this.here[n] === 1
  }

  missing(): number[] {
    const missing: number[] = []
    this.here.forEach((isHere, n) => {
      if (!isHere) missing.push(n)
    })
    return missing
  }

  readSealed(n: number): Bytes {
    const piece = new Uint8Array(pieceLength(this.size, n))
    this.handle.read(piece, { at: this.at(n) })
    return piece
  }

  write(n: number, sealed: Bytes) {
    // Throws or writes less when the disk is full, that depends on the browser
    if (this.handle.write(sealed, { at: this.at(n) }) !== sealed.length) {
      throw new Error("There is no space left on this device.")
    }
    this.here[n] = 1
    this.handle.write(this.here.subarray(n, n + 1), { at: n })
  }

  async seal(n: number, piece: ArrayBuffer): Promise<Bytes> {
    const algorithm = { name: "AES-GCM", iv: nonce(n) }
    return new Uint8Array(
      await crypto.subtle.encrypt(algorithm, this.key, piece)
    )
  }

  async open(n: number, sealed: Bytes): Promise<ArrayBuffer> {
    const algorithm = { name: "AES-GCM", iv: nonce(n) }
    return await crypto.subtle.decrypt(algorithm, this.key, sealed)
  }

  close() {
    this.handle.flush()
    this.handle.close()
  }

  private at(n: number): number {
    return this.here.length + n * SEALED_PIECE
  }
}

/** Every file has a key of its own, so its number is never used twice */
function nonce(n: number): Bytes {
  const nonce = new Uint8Array(12)
  new DataView(nonce.buffer).setUint32(8, n)
  return nonce
}

// Only one handle of a file can be open, and it can be sent and played at once
const opened = new Map<string, { file: Promise<LocalFile>; users: number }>()

async function withFile<T>(
  sealed: Pick<SealedFile, "key" | "size">,
  act: (file: LocalFile) => Promise<T>
): Promise<T> {
  const name = await localName(sealed.key)
  let entry = opened.get(name)
  if (!entry) {
    entry = { file: LocalFile.open(sealed), users: 0 }
    opened.set(name, entry)
  }
  entry.users++
  try {
    return await act(await entry.file)
  } finally {
    entry.users--
    if (entry.users === 0) {
      opened.delete(name)
      await entry.file.then(
        (file) => file.close(),
        () => {}
      )
    }
  }
}

// MARK: The store

/** Tries until there is a connection, `undefined` is for what the store has not */
async function ask(
  url: string,
  init: RequestInit,
  { signal, isOnly }: { signal: AbortSignal; isOnly: boolean }
): Promise<Response | undefined> {
  let tries = 0
  for (let wait = RETRY_MS; ; wait = Math.min(wait * 2, MAX_RETRY_MS)) {
    signal.throwIfAborted()
    try {
      const response = await fetch(url, {
        ...init,
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        ]),
      })
      if (response.ok) return response
      if (response.status === 404) return undefined
      if (response.status === 507 || response.status === 429) {
        throw new NamedError(
          "StoreFullError",
          "The server has no space for it now."
        )
      }
      if (response.status < 500) {
        throw new NamedError("StoreError", `The server said ${response.status}`)
      }
    } catch (e) {
      signal.throwIfAborted()
      const { name } = e as Error
      if (name === "StoreFullError" || name === "StoreError") throw e
    }
    // Offline it is not the fault of the store
    if (!isOnly && navigator.onLine && ++tries >= TRIES_WITH_OTHERS) {
      throw new NamedError("StoreAwayError", "The server does not answer.")
    }
    await sleep(wait, signal)
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener("abort", () => {
      clearTimeout(timer)
      reject(signal.reason)
    })
  })
}

/** Several pieces at a time, stops at the first that fails */
async function forEach(
  pieces: number[],
  signal: AbortSignal,
  act: (n: number) => Promise<void>
) {
  const left = pieces.values()
  let hasFailed = false
  const work = async () => {
    for (const n of left) {
      if (hasFailed) return
      signal.throwIfAborted()
      try {
        await act(n)
      } catch (e) {
        hasFailed = true
        throw e
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, work))
}

async function isWhole(
  { hashes }: SealedFile,
  n: number,
  piece: Bytes
): Promise<boolean> {
  const hash = await crypto.subtle.digest("SHA-256", piece)
  const expected = hashes.subarray(n * HASH, (n + 1) * HASH)
  return toHex(new Uint8Array(hash)) === toHex(expected)
}

const fetching = new Map<string, Promise<Bytes>>()

/** From the store to this device, once for all who want it at the moment */
async function fetchPiece(
  sealed: SealedFile,
  file: LocalFile,
  n: number,
  url: string,
  options: { signal: AbortSignal; isOnly: boolean }
): Promise<Bytes> {
  const { signal } = options
  const address = `${url}/${await storeId(sealed)}/${n}`
  const other = fetching.get(address)
  if (other) {
    try {
      return await other
    } catch (e) {
      // It was stopped only for who asked first
      if ((e as Error).name !== "AbortError" || signal.aborted) throw e
    }
  }
  let piece = fetching.get(address)
  if (!piece) {
    piece = (async () => {
      const response = await ask(address, {}, options)
      if (!response) throw gone()
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (!(await isWhole(sealed, n, bytes))) {
        throw new NamedError("StoreError", "The server has it damaged.")
      }
      file.write(n, bytes)
      return bytes
    })()
    fetching.set(address, piece)
    piece.catch(() => {}).finally(() => fetching.delete(address))
  }
  return await piece
}

// MARK: Calls

interface Context {
  signal: AbortSignal
  onProgress: (bytes: number) => void
}

type Handlers = {
  [Name in keyof Calls]: (
    args: Calls[Name]["args"],
    context: Context
  ) => Promise<Calls[Name]["result"]>
}

const bytesOf = (pieces: number, size: number) => Math.min(pieces * PIECE, size)

const handlers: Handlers = {
  async seal({ key, blob }, { signal }) {
    const { size } = blob
    const hashes = new Uint8Array(countPieces(size) * HASH)
    await withFile({ key, size }, async (file) => {
      for (let n = 0; n < countPieces(size); n++) {
        signal.throwIfAborted()
        const plain = blob.slice(n * PIECE, (n + 1) * PIECE)
        const sealed = await file.seal(n, await plain.arrayBuffer())
        const hash = await crypto.subtle.digest("SHA-256", sealed)
        hashes.set(new Uint8Array(hash), n * HASH)
        file.write(n, sealed)
      }
    })
    return hashes
  },

  async upload({ sealed, url, eraser, isOnly }, { signal, onProgress }) {
    const options = { signal, isOnly }
    const count = countPieces(sealed.size)
    const id = await storeId(sealed)
    const query = new URLSearchParams({
      size: String(sealed.size + count * (SEALED_PIECE - PIECE)),
      eraser,
    })
    const hashes = sealed.hashes as Bytes
    await withFile(sealed, async (file) => {
      // Again when it forgot the file in the middle
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const response = await ask(
          `${url}/${id}?${query}`,
          { method: "PUT", body: hashes },
          options
        )
        if (!response) throw gone()
        const { missing } = (await response.json()) as { missing: number[] }
        let sent = count - missing.length
        onProgress(bytesOf(sent, sealed.size))
        if (missing.length === 0) return

        const mine = missing.filter((n) => file.has(n))
        if (mine.length === 0) throw gone()
        await forEach(mine, signal, async (n) => {
          const body = file.readSealed(n)
          const answer = await ask(
            `${url}/${id}/${n}`,
            { method: "PUT", body },
            options
          )
          if (!answer) return
          sent++
          onProgress(bytesOf(sent, sealed.size))
        })
      }
      throw new NamedError("StoreError", "The server keeps losing it.")
    })
  },

  async load({ sealed, url, isOnly }, { signal, onProgress }) {
    await withFile(sealed, async (file) => {
      const missing = file.missing()
      let loaded = countPieces(sealed.size) - missing.length
      onProgress(bytesOf(loaded, sealed.size))
      if (missing.length > 0 && !url) throw gone()
      await forEach(missing, signal, async (n) => {
        if (!file.has(n))
          await fetchPiece(sealed, file, n, url!, { signal, isOnly })
        loaded++
        onProgress(bytesOf(loaded, sealed.size))
      })
    })
  },

  async read({ sealed, url, isOnly, n }, { signal }) {
    return await withFile(sealed, async (file) => {
      const get = async (n: number) => {
        if (file.has(n)) return file.readSealed(n)
        if (!url) throw gone()
        return await fetchPiece(sealed, file, n, url, { signal, isOnly })
      }
      const last = countPieces(sealed.size) - 1
      for (let next = n + 1; next <= Math.min(n + AHEAD, last); next++) {
        if (file.has(next) || !url) continue
        // On its own, it keeps the file open for as long as it takes
        withFile(sealed, async () => {
          await get(next)
        }).catch(() => {})
      }
      return await file.open(n, await get(n))
    })
  },

  async open({ sealed }, { signal }) {
    return await withFile(sealed, async (file) => {
      if (file.missing().length > 0) throw gone()
      const temporary = await folder(TEMPORARY)
      const plain = await temporary.getFileHandle(crypto.randomUUID(), {
        create: true,
      })
      const handle = await openHandle(plain)
      try {
        for (let n = 0; n < countPieces(sealed.size); n++) {
          signal.throwIfAborted()
          const piece = await file.open(n, file.readSealed(n))
          const bytes = new Uint8Array(piece)
          if (handle.write(bytes, { at: n * PIECE }) !== bytes.length) {
            throw new Error("There is no space left on this device.")
          }
        }
        handle.flush()
      } finally {
        handle.close()
      }
      return await plain.getFile()
    })
  },

  async isComplete(sealed) {
    const files = await folder(FOLDER)
    try {
      await files.getFileHandle(await localName(sealed.key))
    } catch {
      return false
    }
    return await withFile(sealed, async (file) => file.missing().length === 0)
  },

  async missing({ sealed }) {
    return await withFile(sealed, async (file) => file.missing())
  },

  async piece({ sealed, n }) {
    return await withFile(sealed, async (file) => {
      if (!file.has(n)) throw gone()
      return file.readSealed(n).buffer
    })
  },

  async put({ sealed, n, bytes }) {
    if (!(await isWhole(sealed, n, bytes))) return false
    await withFile(sealed, async (file) => {
      if (!file.has(n)) file.write(n, bytes)
    })
    return true
  },

  async remove({ name }, { signal }) {
    const files = await folder(FOLDER)
    // Whoever plays it holds it for a moment, sending it takes longer
    for (let tries = 0; tries < MAX_TRIES; tries++) {
      try {
        if (!opened.has(name)) return await files.removeEntry(name)
      } catch (e) {
        const { name } = e as Error
        if (name === "NotFoundError") return
        // Whoever had it is still closing it
        if (name !== "NoModificationAllowedError") throw e
      }
      await sleep(TRY_MS, signal)
    }
    throw new Error("It is in use, try again later.")
  },
}

const running = new Map<number, AbortController>()
const tell = (answer: Answer, transfer: Transferable[] = []) =>
  self.postMessage(answer, { transfer })

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { id } = data
  if ("isAborted" in data) {
    running.get(id)?.abort()
    return
  }
  const controller = new AbortController()
  running.set(id, controller)
  try {
    const handle = handlers[data.name] as (
      args: unknown,
      context: Context
    ) => Promise<unknown>
    const result = await handle(data.args, {
      signal: controller.signal,
      onProgress: (bytes) => tell({ id, progress: bytes }),
    })
    tell({ id, result }, result instanceof ArrayBuffer ? [result] : [])
  } catch (e) {
    const { name, message } = e as Error
    tell({ id, error: { name, message } })
  } finally {
    running.delete(id)
  }
}
