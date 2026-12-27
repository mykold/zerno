import { MODEL_VERSION } from "./packs.ts"

const BUCKET = "models"

interface StorageBuckets {
  open(
    name: string,
    options: { persisted: boolean }
  ): Promise<{ getDirectory(): Promise<FileSystemDirectoryHandle> }>
  delete(name: string): Promise<void>
}

const { storageBuckets } = navigator as { storageBuckets?: StorageBuckets }

/**
 * Chrome lets a part of the storage be the first to go when there is no space
 * left. Elsewhere it is with the rest of the data, until it is removed
 */
async function modelsFolder(): Promise<FileSystemDirectoryHandle> {
  let root: FileSystemDirectoryHandle
  if (storageBuckets) {
    const bucket = await storageBuckets.open(BUCKET, { persisted: false })
    root = await bucket.getDirectory()
  } else {
    root = await navigator.storage.getDirectory()
  }
  return await root.getDirectoryHandle("models", { create: true })
}

async function namesIn(folder: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = []
  // Not in the types of TypeScript for a page
  const { keys } = folder as unknown as { keys: () => AsyncIterable<string> }
  for await (const name of keys.call(folder)) names.push(name)
  return names
}

/** Deletes the models of other versions */
export async function openModelFolder(): Promise<FileSystemDirectoryHandle> {
  const models = await modelsFolder()
  for (const name of await namesIn(models)) {
    if (name === MODEL_VERSION) continue
    await models.removeEntry(name, { recursive: true })
  }
  return await models.getDirectoryHandle(MODEL_VERSION, { create: true })
}

export async function deleteModels() {
  if (storageBuckets) {
    await storageBuckets.delete(BUCKET)
    return
  }
  const models = await modelsFolder()
  await models.removeEntry(MODEL_VERSION, { recursive: true }).catch((e) => {
    if ((e as Error).name !== "NotFoundError") throw e
  })
}
