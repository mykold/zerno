import { desktop } from "@/lib/desktop"
import { answerFiles } from "./answer-files"
import type { FileCall } from "./app-files"
import type { LanguagePack } from "./packs"

// The model takes about 100 MB of memory, so it does not stay for long
const IDLE_MS = 30_000
const SAMPLE_RATE = 16_000

type Asked =
  | { type: "list" }
  | { type: "download"; pack: string /* LanguagePack.id */ }
  | { type: "remove"; pack: string }
  | { type: "listen"; samples: Float32Array; languages: string[] }

export type SpeechRequest = Asked & {
  id: number
  /** The models are files of the desktop app */
  inApp: boolean
}

export type SpeechAnswer =
  | { id: number; result: unknown }
  | { id: number; error: Error }
  | { id: number; progress: number /* 0 to 1 */ }
  // Only the page can reach the files of the app
  | { call: number; file: FileCall }

/** `text` is empty when nobody speaks; `missing` is a language without its pack */
export type Heard = { text: string; language?: string } | { missing: string }

interface Waiting {
  resolve: (result: unknown) => void
  reject: (error: Error) => void
  onProgress?: (part: number) => void
}

/** An old browser has no way to unpack or store a model */
export const canMakeText =
  "DecompressionStream" in window &&
  "WebAssembly" in window &&
  !!navigator.storage?.getDirectory

let worker: Worker | undefined
let idleTimer = 0
let lastId = 0
const waiting = new Map<number, Waiting>()

function startWorker(): Worker {
  const worker = new Worker(new URL("./speech.worker.ts", import.meta.url), {
    type: "module",
  })
  worker.onmessage = ({ data }: MessageEvent<SpeechAnswer>) => {
    if ("call" in data) {
      answerFiles(worker, data)
      return
    }
    const asked = waiting.get(data.id)!
    if ("progress" in data) {
      asked.onProgress?.(data.progress)
      return
    }
    waiting.delete(data.id)
    if (waiting.size === 0) idleTimer = window.setTimeout(stop, IDLE_MS)
    if ("error" in data) asked.reject(data.error)
    else asked.resolve(data.result)
  }
  worker.onerror = ({ message }) => stop(new Error(message))
  return worker
}

function stop(error?: Error) {
  worker?.terminate()
  worker = undefined
  for (const { reject } of waiting.values()) reject(error!)
  waiting.clear()
}

function ask<T>(
  request: Asked,
  onProgress?: (part: number) => void
): Promise<T> {
  clearTimeout(idleTimer)
  worker ??= startWorker()
  const id = ++lastId
  const inApp = desktop.build?.hasModels === true
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, {
      resolve: resolve as (result: unknown) => void,
      reject,
      onProgress,
    })
    worker!.postMessage({ ...request, id, inApp })
  })
}

/** The ids of the packs on this device */
export function packsOnDevice(): Promise<string[]> {
  return ask({ type: "list" })
}

export function downloadPack(
  pack: LanguagePack,
  onProgress: (part: number) => void
): Promise<void> {
  return ask({ type: "download", pack: pack.id }, onProgress)
}

export function removePack(pack: LanguagePack): Promise<void> {
  return ask({ type: "remove", pack: pack.id })
}

/** Finds out itself which of the languages it is */
export async function textOf(sound: Blob, languages: string[]): Promise<Heard> {
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE)
  const audio = await context.decodeAudioData(await sound.arrayBuffer())
  const samples = audio.getChannelData(0)
  return await ask({ type: "listen", samples, languages })
}
