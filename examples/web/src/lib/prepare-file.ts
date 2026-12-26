import type { ZernoUnsentFile } from "@/service"

export type Prepared = { file: ZernoUnsentFile } | { error: Error }

/** In a worker: shrinking a large photo stops the page, longest on a phone */
export async function prepareFile(file: File): Promise<ZernoUnsentFile> {
  // Vite finds the worker only by the address written in the call
  const worker = new Worker(
    new URL("./prepare-file.worker.ts", import.meta.url),
    { type: "module" }
  )
  try {
    const answer = await new Promise<Prepared>((resolve, reject) => {
      worker.onmessage = ({ data }) => resolve(data)
      worker.onerror = ({ message }) => reject(new Error(message))
      worker.postMessage(file)
    })
    if ("error" in answer) throw answer.error
    return answer.file
  } finally {
    worker.terminate()
  }
}
