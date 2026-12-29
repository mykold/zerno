import { stickerHash, type ZernoUnsentFile } from "@/service"
import {
  chooseMetadata,
  type RemovedMetadata,
  type UnsentFile,
} from "./metadata"

/** A picture that was changed here */
export interface DrawnPicture {
  bitmap: ImageBitmap
  name: string
  type: string /* MIME, of the file that it was */
  metadata?: RemovedMetadata
}

export interface PrepareRequest {
  original: File | DrawnPicture
  isSticker: boolean
}

export type Prepared = { file: UnsentFile } | { error: Error }

export async function prepareFile(
  original: File | DrawnPicture
): Promise<ZernoUnsentFile> {
  return chooseMetadata(await prepareWithMetadata(original), false)
}

/** For where you can choose to send the metadata too */
export async function prepareWithMetadata(
  original: File | DrawnPicture
): Promise<UnsentFile> {
  return await prepare({ original, isSticker: false })
}

/** A picture as a sticker */
export async function prepareSticker(
  original: DrawnPicture
): Promise<ZernoUnsentFile> {
  const prepared = chooseMetadata(
    await prepare({ original, isSticker: true }),
    false
  )
  return {
    ...prepared,
    sticker: await stickerHash(prepared.bytes as Uint8Array),
  }
}

/** In a worker: shrinking a large photo stops the page, longest on a phone */
async function prepare(request: PrepareRequest): Promise<UnsentFile> {
  // Vite finds the worker only by the address written in the call
  const worker = new Worker(
    new URL("./prepare-file.worker.ts", import.meta.url),
    { type: "module" }
  )
  try {
    const answer = await new Promise<Prepared>((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data)
      worker.onerror = ({ message }) => reject(new Error(message))
      worker.postMessage(request)
    })
    if ("error" in answer) throw answer.error
    return answer.file
  } finally {
    worker.terminate()
  }
}
