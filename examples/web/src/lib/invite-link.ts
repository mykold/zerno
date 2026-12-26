import {
  parseAutomergeUrl,
  stringifyAutomergeUrl,
  type AutomergeUrl,
  type BinaryDocumentId,
} from "@automerge/automerge-repo"
import { fromHex, toHex } from "zerno-core"

// The secret goes after "#", so it never reaches the server
const MARK = "#invite="
const VERSION = 2
const POWERS = ["relay", "read", "edit", "admin"]

export interface InviteLink {
  channelUrl: AutomergeUrl
  group: string /* GroupId hex */
  power: string /* "relay" | "read" | "edit" | "admin" */
  secret: Uint8Array
  name: string /* the channel's name when the invite was created */
  expires?: number /* ms */
}

export function hasExpired({ expires }: { expires?: number }): boolean {
  if (expires === undefined) return false
  return expires <= Date.now()
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

function fromBase64Url(text: string): Uint8Array {
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/")
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")
  return Uint8Array.from(atob(padded), (char) => char.charCodeAt(0))
}

export function inviteLink(invite: InviteLink): string {
  const doc = parseAutomergeUrl(invite.channelUrl).binaryDocumentId
  const group = fromHex(invite.group)
  const name = new TextEncoder().encode(invite.name)
  const bytes = new Uint8Array(
    8 + doc.length + group.length + invite.secret.length + name.length
  )
  let at = 0
  bytes[at++] = VERSION
  bytes[at++] = doc.length
  bytes.set(doc, at)
  at += doc.length
  bytes.set(group, at)
  at += group.length
  bytes[at++] = POWERS.indexOf(invite.power)
  // Seconds, 0 for never
  new DataView(bytes.buffer).setUint32(
    at,
    Math.ceil((invite.expires ?? 0) / 1000)
  )
  at += 4
  bytes[at++] = invite.secret.length
  bytes.set(invite.secret, at)
  at += invite.secret.length
  bytes.set(name, at)
  return `${location.origin}/${MARK}${toBase64Url(bytes)}`
}

/** The invite in the address bar, or `undefined`; throws on a malformed one */
export function openedInvite(hash = location.hash): InviteLink | undefined {
  if (!hash.startsWith(MARK)) return undefined
  const bytes = fromBase64Url(hash.slice(MARK.length))
  let at = 0
  if (bytes[at++] !== VERSION) throw new Error("Invalid invite link")
  const docLength = bytes[at++]
  const doc = bytes.slice(at, at + docLength) as BinaryDocumentId
  at += docLength
  const group = toHex(bytes.slice(at, at + 32))
  at += 32
  const power = POWERS[bytes[at++]]
  const expires = new DataView(bytes.buffer).getUint32(at) * 1000
  at += 4
  const secretLength = bytes[at++]
  const secret = bytes.slice(at, at + secretLength)
  at += secretLength
  if (!power || secret.length !== secretLength) {
    throw new Error("Invalid invite link")
  }
  const invite: InviteLink = {
    channelUrl: stringifyAutomergeUrl({ documentId: doc }),
    group,
    power,
    secret,
    name: new TextDecoder().decode(bytes.slice(at)),
  }
  if (expires) invite.expires = expires
  return invite
}
