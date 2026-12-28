import { fromBase64 } from "zerno-core"

// Web Push without a server: the device that is told makes the key, and gives
// it to those who may tell it something. RFC 8291 (content), RFC 8292 (sender)

/** Where a device is reached, and what it takes to do it */
export interface PushAddress {
  endpoint: string
  /** The device's own, only it can read what is sent */
  publicKey: Uint8Array
  secret: Uint8Array
  /** What the push service lets in, 65 bytes and 32 */
  senderKey: Uint8Array
  senderSecret: Uint8Array
}

const CURVE = { name: "ECDSA", namedCurve: "P-256" }
const RECORD_SIZE = 4096 /* bytes, the most that all of them take */
const TOKEN_MS = 12 * 60 * 60_000 /* a day at most */
// Apple wants one token for at least an hour
const KEEP_TOKEN_MS = 2 * 60 * 60_000

type Bytes = Uint8Array<ArrayBuffer>

function toBase64(bytes: Uint8Array): string {
  let text = ""
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text)
}

export function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "")
}

export function fromBase64Url(text: string): Uint8Array {
  return fromBase64(text.replaceAll("-", "+").replaceAll("_", "/"))
}

function join(...parts: Uint8Array[]): Bytes {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const all = new Uint8Array(size)
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

const utf8 = (text: string) => new TextEncoder().encode(text)

export async function createSenderKey(): Promise<
  Pick<PushAddress, "senderKey" | "senderSecret">
> {
  const pair = await crypto.subtle.generateKey(CURVE, true, ["sign", "verify"])
  const { d } = await crypto.subtle.exportKey("jwk", pair.privateKey)
  const senderKey = await crypto.subtle.exportKey("raw", pair.publicKey)
  return {
    senderKey: new Uint8Array(senderKey),
    senderSecret: fromBase64Url(d!),
  }
}

async function derive(
  secret: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number /* bytes */
): Promise<Bytes> {
  const key = await crypto.subtle.importKey(
    "raw",
    join(secret),
    "HKDF",
    false,
    ["deriveBits"]
  )
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: join(salt), info: join(info) },
    key,
    length * 8
  )
  return new Uint8Array(bits)
}

async function encrypt(address: PushAddress, text: string): Promise<Bytes> {
  const curve = { name: "ECDH", namedCurve: "P-256" }
  const receiver = join(address.publicKey)
  const pair = await crypto.subtle.generateKey(curve, true, ["deriveBits"])
  const sender = new Uint8Array(
    await crypto.subtle.exportKey("raw", pair.publicKey)
  )
  const shared = await crypto.subtle.deriveBits(
    {
      name: "ECDH",
      public: await crypto.subtle.importKey("raw", receiver, curve, false, []),
    },
    pair.privateKey,
    256
  )
  const info = join(utf8("WebPush: info\0"), receiver, sender)
  const secret = await derive(new Uint8Array(shared), address.secret, info, 32)

  const salt = crypto.getRandomValues(new Uint8Array(16))
  const key = await derive(
    secret,
    salt,
    utf8("Content-Encoding: aes128gcm\0"),
    16
  )
  const iv = await derive(secret, salt, utf8("Content-Encoding: nonce\0"), 12)
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await crypto.subtle.importKey("raw", key, "AES-GCM", false, ["encrypt"]),
    // The last record ends with a 2
    join(utf8(text), new Uint8Array([2]))
  )
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, RECORD_SIZE)
  return join(
    salt,
    size,
    new Uint8Array([sender.length]),
    sender,
    new Uint8Array(encrypted)
  )
}

const tokens = new Map<
  string /* origin and sender key */,
  { value: string; until: number }
>()

async function authorization(address: PushAddress): Promise<string> {
  const { origin } = new URL(address.endpoint)
  const publicKey = toBase64Url(address.senderKey)
  const known = tokens.get(origin + publicKey)
  if (known && known.until > Date.now()) return known.value

  const claims = {
    aud: origin,
    exp: Math.floor((Date.now() + TOKEN_MS) / 1000),
    // They want a contact, and there is nobody to name
    sub: "https://example.com",
  }
  const head = utf8(JSON.stringify({ typ: "JWT", alg: "ES256" }))
  const token = `${toBase64Url(head)}.${toBase64Url(utf8(JSON.stringify(claims)))}`
  const key = await crypto.subtle.importKey(
    "jwk",
    {
      kty: "EC",
      crv: "P-256",
      x: toBase64Url(address.senderKey.slice(1, 33)),
      y: toBase64Url(address.senderKey.slice(33)),
      d: toBase64Url(address.senderSecret),
    },
    CURVE,
    false,
    ["sign"]
  )
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    utf8(token)
  )
  const signed = `${token}.${toBase64Url(new Uint8Array(signature))}`
  const value = `vapid t=${signed}, k=${publicKey}`
  tokens.set(origin + publicKey, { value, until: Date.now() + KEEP_TOKEN_MS })
  return value
}

// MARK: The proxy, see push-proxy.js

/** The first of the addresses that has one */
export async function findPushProxy(
  urls: string[]
): Promise<string | undefined> {
  for (const url of urls) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) })
      const { push } = await response.json()
      if (push === true) return url
    } catch {
      // Most relays have none
    }
  }
  return undefined
}

/** Resolves with the status that the push service answered */
export async function sendPush(args: {
  proxy: string
  address: PushAddress
  payload: unknown
}): Promise<number> {
  const { proxy, address, payload } = args
  const body = await encrypt(address, JSON.stringify(payload))
  const response = await fetch(proxy, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      endpoint: address.endpoint,
      authorization: await authorization(address),
      body: toBase64(body),
    }),
  })
  return response.status
}
