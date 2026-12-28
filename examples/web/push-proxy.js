// @ts-check
// Hands notifications over to Apple, Google and the others, because they take
// none straight from a page. It keeps nothing and cannot read them.
// `pnpm dev` has it built in, next to a relay of your own run
//   node push-proxy.js [port]
// and lead `/push` of the relay's address to it
import { createServer } from "node:http"
import { pathToFileURL } from "node:url"

// Or anyone could reach anything through it
const SERVICES =
  /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/
const MAX_REQUEST = 8192 /* bytes, a notification has at most 4096 */
const MAX_A_MINUTE = 60 /* to one device */
const TTL = 86_400 /* s, how long they wait for a device that is offline */

/** @type {Map<string, number>} */
let sent = new Map()
let minute = 0

/** @param {string} endpoint */
function isTooMany(endpoint) {
  const now = Math.floor(Date.now() / 60_000)
  if (now !== minute) sent = new Map()
  minute = now
  const count = (sent.get(endpoint) ?? 0) + 1
  sent.set(endpoint, count)
  return count > MAX_A_MINUTE
}

/** @param {import("node:http").IncomingMessage} request */
async function readBody(request) {
  const chunks = []
  let size = 0
  for await (const chunk of request) {
    size += chunk.length
    if (size > MAX_REQUEST) return undefined
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString("utf8")
}

/**
 * @param {string} text
 * @returns {{ endpoint: URL, authorization: string, body: string } | undefined}
 */
function parse(text) {
  try {
    const { endpoint, authorization, body } = JSON.parse(text)
    if (typeof authorization !== "string" || typeof body !== "string") return
    const url = new URL(endpoint)
    if (url.protocol !== "https:" || url.port !== "") return
    if (!SERVICES.test(url.hostname)) return
    return { endpoint: url, authorization, body }
  } catch {
    return undefined
  }
}

/** @param {import("node:http").IncomingMessage} request */
async function forward(request) {
  const text = await readBody(request)
  if (text === undefined) return 413
  const push = parse(text)
  if (!push) return 400
  if (isTooMany(push.endpoint.href)) return 429
  try {
    const response = await fetch(push.endpoint, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: push.authorization,
        "Content-Encoding": "aes128gcm",
        TTL: String(TTL),
        Urgency: "high",
      },
      body: Buffer.from(push.body, "base64"),
    })
    return response.status
  } catch {
    return 502
  }
}

/**
 * @param {import("node:http").IncomingMessage} request
 * @param {import("node:http").ServerResponse} response
 */
export async function pushProxy(request, response) {
  // The app can be on another address than the relay
  response.setHeader("Access-Control-Allow-Origin", "*")
  response.setHeader("Access-Control-Allow-Headers", "Content-Type")
  response.setHeader("Cache-Control", "no-store")
  if (request.method === "GET") {
    response.setHeader("Content-Type", "application/json")
    response.end('{"push":true}')
    return
  }
  response.statusCode = 405
  if (request.method === "OPTIONS") response.statusCode = 204
  if (request.method === "POST") response.statusCode = await forward(request)
  response.end()
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const port = Number(process.argv[2] ?? 8945)
  createServer((request, response) => {
    pushProxy(request, response).catch(() => response.destroy())
  }).listen(port, "127.0.0.1", () => console.log(`Listening on ${port}`))
}
