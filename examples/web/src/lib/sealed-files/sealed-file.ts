import { toHex } from "zerno-core"

// A large file goes in pieces, each encrypted with the key of the file and
// known by its hash. They are the same here and in the store, `file-store.js`

const SEAL = 16 /* bytes, what AES-GCM adds */
export const HASH = 32 /* bytes */
/** Of an encrypted piece, the last one is smaller */
export const SEALED_PIECE = 1024 * 1024
export const PIECE = SEALED_PIECE - SEAL

/** All that it takes to get the file and to read it */
export interface SealedFile {
  key: Uint8Array
  /** SHA-256 of the pieces, one after another */
  hashes: Uint8Array
  /** Of the file itself, in bytes */
  size: number
}

export function countPieces(size: number): number {
  return Math.ceil(size / PIECE)
}

/** Of the encrypted one */
export function pieceLength(size: number, n: number): number {
  return Math.min(PIECE, size - n * PIECE) + SEAL
}

export function sealedSize(size: number): number {
  return size + countPieces(size) * SEAL
}

/** The largest file that takes at most so many bytes */
export function largestIn(sealed: number): number {
  return Math.max(0, sealed - Math.ceil(sealed / SEALED_PIECE) * SEAL)
}

async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", bytes as BufferSource)
  return toHex(new Uint8Array(hash))
}

/** Its name in the store */
export async function storeId({ hashes }: SealedFile): Promise<string> {
  return await sha256(hashes)
}

/** Its name on this device, known before the pieces are */
export async function localName(key: Uint8Array): Promise<string> {
  return await sha256(key)
}

/** Deletes one copy of it from the store, `fileId` is of the `ZernoFile` */
export async function eraserOf(
  { key }: SealedFile,
  fileId: string
): Promise<{ secret: string; hash: string }> {
  const text = new TextEncoder()
  const secret = await sha256(text.encode(`erase ${toHex(key)} ${fileId}`))
  return { secret, hash: await sha256(text.encode(secret)) }
}
