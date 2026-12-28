// @ts-check
// Keeps large files for a while, until the others have them. All of it is
// encrypted before it comes, and it never takes more space than you give it.
//   node file-store.js --dir ./files --space 500MB [--days 30] [--share 0.5]
//     [--port 8946] [--address-header cf-connecting-ip]
// and lead `/files` of the relay's address to it
//
//   GET    /files              what it can take now
//   PUT    /files/<id>         the hashes of all pieces, `id` is the hash of them
//            ?size=<bytes>     of all pieces together
//            &seconds=<n>      when it should be kept for less
//            &eraser=<hash>    of a secret that can delete it. Announced with
//                              several, it goes once all of them are used
//   PUT    /files/<id>/<n>     a piece
//   GET    /files/<id>         the hashes again
//   GET    /files/<id>/<n>     a piece
//   GET    /files/<id>/about   until when it is here, and what is missing
//   DELETE /files/<id>         with `Authorization: Bearer <secret>`
import { createHash } from "node:crypto"
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  statfs,
  writeFile,
} from "node:fs/promises"
import { createServer } from "node:http"
import path from "node:path"
import { pathToFileURL } from "node:url"
import { parseArgs } from "node:util"

/** Of a piece and of the hashes. nginx takes no larger request by default */
const PIECE = 1024 * 1024
const HASH = 32 /* bytes */
const HOUR = 3_600_000
/** Never touched, or the rest of the server stops when the disk is full */
const DISK_RESERVE = 256 * 1024 * 1024
/** An upload without a new piece for so long is given up */
const STALLED = 6 * HOUR
const SWEEP_EVERY = 60_000
/** Each holds a piece in memory */
const MAX_AT_ONCE = 64
const MAX_ERASERS = 100

/**
 * @typedef {object} Options
 * @property {string} dir
 * @property {number} space bytes
 * @property {number} days the longest that anything is kept
 * @property {number} share how much of the space one address can take, 0 to 1
 * @property {string} [addressHeader] where a proxy in front says who it is
 *
 * @typedef {object} StoredFile
 * @property {Buffer} hashes
 * @property {number} size
 * @property {number} until
 * @property {string[]} erasers empty if nobody can delete it
 * @property {Set<number>} pieces that are here
 * @property {number} changedAt
 * @property {string} [address] only in memory
 */

/** @param {Uint8Array | string} content */
const sha256 = (content) => createHash("sha256").update(content).digest("hex")

/** @param {StoredFile} file */
const about = ({ size, until, erasers }) =>
  JSON.stringify({ size, until, erasers })

/** @param {StoredFile} file */
function missingOf({ hashes, pieces }) {
  const missing = []
  for (let n = 0; n < hashes.length / HASH; n++) {
    if (!pieces.has(n)) missing.push(n)
  }
  return missing
}

class Refusal extends Error {
  /**
   * @param {number} status
   * @param {string} message
   */
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export class FileStore {
  /** @type {Map<string, StoredFile>} */
  #files = new Map()

  /** @param {Options} options */
  constructor(options) {
    this.options = options
  }

  /** Finds what was here before a restart */
  async open() {
    const { dir } = this.options
    await mkdir(dir, { recursive: true })
    for (const id of await readdir(dir)) {
      if (!/^[0-9a-f]{64}$/.test(id)) continue
      try {
        const said = JSON.parse(await readFile(this.#path(id, "about"), "utf8"))
        const hashes = await readFile(this.#path(id, "hashes"))
        const pieces = await this.#onDisk(id)
        const file = { ...said, hashes, pieces, changedAt: Date.now() }
        this.#files.set(id, file)
      } catch {
        // It stopped in the middle of announcing it
        await rm(this.#path(id), { recursive: true, force: true })
      }
    }
    await this.sweep()
  }

  /**
   * @param {string} id
   * @param {string} [name]
   */
  #path(id, name = "") {
    return path.join(this.options.dir, id, name)
  }

  /** @param {string} id */
  async #onDisk(id) {
    const names = await readdir(this.#path(id)).catch(() => [])
    return new Set(names.filter((name) => /^\d+$/.test(name)).map(Number))
  }

  /** What is promised counts too, not only what has come */
  #used(address = "") {
    let used = 0
    for (const file of this.#files.values()) {
      if (!address || file.address === address) used += file.size
    }
    return used
  }

  async #diskFree() {
    const { bavail, bsize } = await statfs(this.options.dir)
    return bavail * bsize - DISK_RESERVE
  }

  /** @param {number} diskFree */
  #free(diskFree) {
    let expected = 0
    for (const { size, pieces } of this.#files.values()) {
      expected += Math.max(0, size - pieces.size * PIECE)
    }
    const { space } = this.options
    return Math.max(0, Math.min(space - this.#used(), diskFree - expected))
  }

  /**
   * How long a file is kept: a small one long, one that takes all that is left
   * for an hour
   *
   * @param {number} size
   * @param {number} free
   */
  #time(size, free) {
    const longest = this.options.days * 24 * HOUR
    return Math.max(HOUR, longest * (1 - size / free) ** 2)
  }

  /** @param {string} address */
  async limits(address) {
    const { space, share, days } = this.options
    const free = this.#free(await this.#diskFree())
    const largest = Math.min(free, space * share - this.#used(address))
    return { piece: PIECE, space, free, largest: Math.max(0, largest), days }
  }

  /**
   * Takes the space for a file. The same one again goes on where it stopped
   *
   * @param {{ id: string, hashes: Buffer, size: number, seconds: number,
   *   eraser: string | null, address: string }} args
   */
  async announce({ id, hashes, size, seconds, eraser, address }) {
    const count = hashes.length / HASH
    if (sha256(hashes) !== id) throw new Refusal(400, "Another id")
    if (!Number.isInteger(count) || Math.ceil(size / PIECE) !== count) {
      throw new Refusal(400, "The size does not match the pieces")
    }
    await this.sweep()
    const diskFree = await this.#diskFree()

    // Nothing is awaited until the space is taken, or two could take the same
    const known = this.#files.get(id)
    const free = this.#free(diskFree) + (known?.size ?? 0)
    if (!known) {
      if (size > free) throw new Refusal(507, "No space for it now")
      const { space, share } = this.options
      if (this.#used(address) + size > space * share) {
        throw new Refusal(429, "Too much from one address")
      }
    }
    const time = Math.min(this.#time(size, free), seconds * 1000)
    // What was promised before is never made shorter
    const until = Math.max(known?.until ?? 0, Math.round(Date.now() + time))
    const file = known ?? {
      hashes,
      size,
      until,
      erasers: eraser ? [eraser] : [],
      pieces: new Set(),
      changedAt: 0,
      address,
    }
    file.until = until
    const { erasers } = file
    if (!eraser || erasers.length >= MAX_ERASERS) file.erasers = []
    else if (erasers.length > 0 && !erasers.includes(eraser)) {
      erasers.push(eraser)
    }
    file.changedAt = Date.now()
    // Forgotten in a restart
    file.address ??= address
    this.#files.set(id, file)
    await mkdir(this.#path(id), { recursive: true })
    await writeFile(this.#path(id, "hashes"), hashes)
    await writeFile(this.#path(id, "about"), about(file))

    return { until, missing: missingOf(file) }
  }

  /**
   * @param {string} id
   * @param {number} n
   * @param {Buffer} piece
   */
  async write(id, n, piece) {
    const file = this.#find(id)
    const hash = file.hashes.subarray(n * HASH, (n + 1) * HASH)
    if (hash.length === 0) throw new Refusal(404, "No such piece")
    if (sha256(piece) !== hash.toString("hex")) {
      throw new Refusal(400, "The piece is damaged")
    }
    const isLast = n === file.hashes.length / HASH - 1
    const size = isLast ? file.size - n * PIECE : PIECE
    if (piece.length !== size) throw new Refusal(400, "Another size")

    // A piece that is only half written would be served
    const part = this.#path(id, `${n}.${Math.random()}.part`)
    await writeFile(part, piece)
    await rename(part, this.#path(id, String(n)))
    file.pieces.add(n)
    file.changedAt = Date.now()
  }

  /** @param {string} id */
  about(id) {
    const file = this.#find(id)
    return { until: file.until, missing: missingOf(file) }
  }

  /** @param {string} id */
  hashes(id) {
    return this.#find(id).hashes
  }

  /**
   * @param {string} id
   * @param {number} n
   */
  async read(id, n) {
    const file = this.#find(id)
    if (!file.pieces.has(n)) throw new Refusal(404, "Not here yet")
    try {
      return await readFile(this.#path(id, String(n)))
    } catch (error) {
      // Somebody cleaned the folder, so others can bring it back
      console.error(error)
      file.pieces = await this.#onDisk(id)
      throw new Refusal(404, "Lost here")
    }
  }

  /**
   * @param {string} id
   * @param {string} secret
   */
  async erase(id, secret) {
    const file = this.#find(id)
    const at = file.erasers.indexOf(sha256(secret))
    if (at === -1) throw new Refusal(403, "Not yours to delete")
    file.erasers.splice(at, 1)
    if (file.erasers.length === 0) await this.#delete(id)
    else await writeFile(this.#path(id, "about"), about(file))
  }

  /** Deletes what is over, by the clock of the server alone */
  async sweep() {
    const now = Date.now()
    for (const [id, { until, pieces, hashes, changedAt }] of this.#files) {
      const isWhole = pieces.size * HASH === hashes.length
      const isStalled = !isWhole && now - changedAt > STALLED
      if (until <= now || isStalled) await this.#delete(id)
    }
  }

  /** @param {string} id */
  #find(id) {
    const file = this.#files.get(id)
    if (!file || file.until <= Date.now()) {
      throw new Refusal(404, "No such file")
    }
    return file
  }

  /** @param {string} id */
  async #delete(id) {
    this.#files.delete(id)
    await rm(this.#path(id), { recursive: true, force: true })
  }
}

// MARK: Requests

/** @param {import("node:http").IncomingMessage} request */
async function readBody(request) {
  // Known before it comes, so there is an answer and not a broken connection
  if (Number(request.headers["content-length"]) > PIECE) {
    throw new Refusal(413, "Larger than a piece")
  }
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > PIECE) throw new Refusal(413, "Larger than a piece")
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

/**
 * @param {FileStore} store
 * @returns {(request: import("node:http").IncomingMessage,
 *   response: import("node:http").ServerResponse) => Promise<void>}
 */
export function fileStoreHandler(store) {
  let atOnce = 0

  /**
   * @param {import("node:http").IncomingMessage} request
   * @returns {Promise<Buffer | object | void>}
   */
  const answer = async (request) => {
    const url = new URL(request.url ?? "/", "http://store")
    const route = /^(?:\/files)?(?:\/([0-9a-f]{64})(?:\/(\d{1,5}|about))?)?\/?$/
    const match = route.exec(url.pathname)
    if (!match) throw new Refusal(404, "No such address")
    const id = match[1]
    const isAbout = match[2] === "about"
    const n = match[2] && !isAbout ? Number(match[2]) : undefined

    const { addressHeader } = store.options
    const said = addressHeader && request.headers[addressHeader]
    const address = String(said || request.socket.remoteAddress)

    if (request.method === "GET") {
      if (!id) return await store.limits(address)
      if (isAbout) return store.about(id)
      return n === undefined ? store.hashes(id) : await store.read(id, n)
    }
    if (request.method === "PUT" && id && !isAbout) {
      const body = await readBody(request)
      if (n !== undefined) return await store.write(id, n, body)

      const { searchParams } = url
      const size = Number(searchParams.get("size"))
      const seconds = Number(searchParams.get("seconds") ?? Infinity)
      const eraser = searchParams.get("eraser")
      if (!Number.isSafeInteger(size) || size <= 0 || !(seconds > 0)) {
        throw new Refusal(400, "Wrong size or time")
      }
      if (eraser !== null && !/^[0-9a-f]{64}$/.test(eraser)) {
        throw new Refusal(400, "The eraser is not a hash")
      }
      return await store.announce({
        id,
        hashes: body,
        size,
        seconds,
        eraser,
        address,
      })
    }
    if (request.method === "DELETE" && id && !match[2]) {
      const secret = request.headers.authorization?.replace("Bearer ", "")
      return await store.erase(id, secret ?? "")
    }
    throw new Refusal(405, "Not possible")
  }

  return async (request, response) => {
    // The app can be on another address than the relay
    response.setHeader("Access-Control-Allow-Origin", "*")
    response.setHeader("Access-Control-Allow-Methods", "GET, PUT, DELETE")
    response.setHeader("Access-Control-Allow-Headers", "Authorization")
    response.setHeader("Access-Control-Max-Age", "86400")
    // A cache on the way would keep what is deleted here
    response.setHeader("Cache-Control", "no-store")
    if (request.method === "OPTIONS") {
      response.statusCode = 204
      response.end()
      return
    }
    if (atOnce >= MAX_AT_ONCE) {
      response.writeHead(503, { "Retry-After": "2", Connection: "close" })
      response.end()
      return
    }

    atOnce++
    // Who reads slowly holds the memory until the end
    response.once("close", () => atOnce--)
    try {
      const content = await answer(request)
      if (!content) {
        response.statusCode = 204
        response.end()
      } else if (Buffer.isBuffer(content)) {
        response.setHeader("Content-Type", "application/octet-stream")
        response.end(content)
      } else {
        response.setHeader("Content-Type", "application/json")
        response.end(JSON.stringify(content))
      }
    } catch (error) {
      if (!(error instanceof Refusal)) {
        // Deleted while it was read, or the disk refused
        console.error(error)
      }
      response.statusCode = error instanceof Refusal ? error.status : 500
      // The rest of a request that is too large is not waited for
      if (!request.complete) response.setHeader("Connection", "close")
      response.setHeader("Content-Type", "application/json")
      const message = error instanceof Refusal ? error.message : "Failed"
      response.end(JSON.stringify({ error: message }))
    }
  }
}

// MARK: Start

/** @param {string} text like 500MB */
function parseSpace(text) {
  const [, number, unit] = /^(\d+(?:\.\d+)?)(MB|GB|TB)$/i.exec(text) ?? []
  if (!number) throw new Error(`--space is like 500MB or 20GB, not "${text}"`)
  const power = { MB: 2, GB: 3, TB: 4 }[unit.toUpperCase()] ?? 2
  return Number(number) * 1024 ** power
}

async function main() {
  const { values } = parseArgs({
    options: {
      dir: { type: "string" },
      space: { type: "string" },
      days: { type: "string", default: "30" },
      share: { type: "string", default: "0.5" },
      port: { type: "string", default: "8946" },
      "address-header": { type: "string" },
    },
  })
  if (!values.dir || !values.space) {
    throw new Error("Say where and how much: --dir ./files --space 500MB")
  }
  const store = new FileStore({
    dir: values.dir,
    space: parseSpace(values.space),
    days: Number(values.days),
    share: Number(values.share),
    addressHeader: values["address-header"],
  })
  await store.open()
  setInterval(() => store.sweep().catch(console.error), SWEEP_EVERY)

  const handle = fileStoreHandler(store)
  createServer((request, response) => {
    handle(request, response).catch(() => response.destroy())
  }).listen(Number(values.port), "127.0.0.1", () => {
    console.log(`Keeps up to ${values.space} on ${values.port}`)
  })
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  await main()
}
