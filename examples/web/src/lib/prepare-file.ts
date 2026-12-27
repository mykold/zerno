import { stickerHash, type ZernoUnsentFile } from "@/service"

export interface PrepareRequest {
  file: File
  isSticker: boolean
}

export type Prepared = { file: ZernoUnsentFile } | { error: Error }

export async function prepareFile(file: File): Promise<ZernoUnsentFile> {
  return await prepare({ file, isSticker: false })
}

/** A picture as a sticker */
export async function prepareSticker(file: File): Promise<ZernoUnsentFile> {
  const prepared = await prepare({ file, isSticker: true })
  return { ...prepared, sticker: await stickerHash(prepared.bytes) }
}

/** In a worker: shrinking a large photo stops the page, longest on a phone */
async function prepare(request: PrepareRequest): Promise<ZernoUnsentFile> {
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
