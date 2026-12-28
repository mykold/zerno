import type { ZernoLargeFile } from "@/service"
import { PIECE } from "./sealed-files/sealed-file"

interface Streamed {
  file: ZernoLargeFile
  read: (n: number) => Promise<ArrayBuffer>
}

const streamed = new Map<string /* ZernoFile.id */, Streamed>()

/**
 * An address that a player can read any part of: `sw.js` asks this page for the
 * pieces, so keys never leave it. `undefined` where there is no service worker
 */
export function streamUrl(
  file: ZernoLargeFile,
  read: Streamed["read"]
): string | undefined {
  if (!navigator.serviceWorker?.controller) return undefined
  if (streamed.size === 0) {
    navigator.serviceWorker.addEventListener("message", answer)
  }
  streamed.set(file.id, { file, read })
  return `/stream/${file.id}`
}

async function answer({ data, ports: [port] }: MessageEvent) {
  if (data.type !== "stream") return
  const { file, read } = streamed.get(data.id) ?? {}
  if (!file || !read) {
    port.postMessage(undefined)
    return
  }
  if (data.n === undefined) {
    const { size, type } = file
    port.postMessage({ size, piece: PIECE, type })
    return
  }
  try {
    const piece = await read(data.n)
    port.postMessage(piece, [piece])
  } catch (e) {
    console.warn(`Could not read ${file.name}`, e)
    port.postMessage(undefined)
  }
}
