import { formatDuration } from "@/utilities"
import type { FileMetadata } from "./metadata"

export interface CompressRequest {
  file: File
  /** In bytes. Without it only the metadata is dropped */
  maxSize?: number
}

export interface CompressedVideo {
  video: File
  /** What was removed, and the video with it */
  metadata?: FileMetadata & { video: File }
}

export type CompressAnswer =
  | { percent: number }
  | CompressedVideo
  | { maxSeconds: number }
  | { error: Error }

export interface CompressOptions {
  maxSize?: number
  signal?: AbortSignal
  onPercent?: (percent: number) => void
}

/** Not every system knows the type of these */
const VIDEO_NAME = /\.(mp4|m4v|mov|3gp|webm|mkv)$/i

export function isVideoFile({ name, type }: File): boolean {
  return type.startsWith("video/") || (!type && VIDEO_NAME.test(name))
}

/**
 * A smaller copy, always without its metadata, such as where it was filmed.
 * Throws if it is too long to fit.
 */
export async function compressVideo(
  file: File,
  { maxSize, signal, onPercent }: CompressOptions = {}
): Promise<CompressedVideo> {
  // Vite finds the worker only by the address written in the call
  const worker = new Worker(
    new URL("./compress-video.worker.ts", import.meta.url),
    { type: "module" }
  )
  // A phone that turns its screen off stops the page too
  const lock = navigator.wakeLock?.request("screen").catch(() => undefined)
  try {
    return await new Promise((resolve, reject) => {
      signal?.throwIfAborted()
      signal?.addEventListener("abort", () => reject(signal.reason))
      worker.onerror = ({ message }) => reject(new Error(message))
      worker.onmessage = ({ data }: MessageEvent<CompressAnswer>) => {
        if ("percent" in data) onPercent?.(data.percent)
        else if ("error" in data) reject(data.error)
        else if ("video" in data) resolve(data)
        else {
          const longest = formatDuration(data.maxSeconds)
          reject(new Error(`A video of up to ${longest} fits.`))
        }
      }
      worker.postMessage({ file, maxSize } satisfies CompressRequest)
    })
  } finally {
    worker.terminate()
    lock?.then((lock) => lock?.release())
  }
}
