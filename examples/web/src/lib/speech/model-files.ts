import { MODEL_VERSION } from "./packs.ts"

// MARK: ModelFiles

/** Where the models are kept, it knows only those of `MODEL_VERSION` */
export interface ModelFiles {
  /** In bytes, only of the files that are there */
  sizes(): Promise<Map<string, number>>
  read(name: string): Promise<Blob>
  write(name: string, bytes: Uint8Array<ArrayBuffer>): Promise<void>
  remove(name: string): Promise<void>
}

// MARK: In the browser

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

/** Only in a worker, so not in the types of the page */
interface SyncAccessHandle {
  write(bytes: Uint8Array): number
  truncate(size: number): void
  flush(): void
  close(): void
}

/** Files of the browser, each version in a folder of its own */
export class BrowserFiles implements ModelFiles {
  private readonly folder: FileSystemDirectoryHandle

  private constructor(folder: FileSystemDirectoryHandle) {
    this.folder = folder
  }

  /** Deletes the models of other versions */
  static async open(): Promise<BrowserFiles> {
    const models = await modelsFolder()
    for (const name of await namesIn(models)) {
      if (name === MODEL_VERSION) continue
      await models.removeEntry(name, { recursive: true })
    }
    return new BrowserFiles(
      await models.getDirectoryHandle(MODEL_VERSION, { create: true })
    )
  }

  async sizes() {
    const sizes = new Map<string, number>()
    for (const name of await namesIn(this.folder)) {
      const { size } = await this.read(name)
      // Its writing was cut off
      if (size > 0) sizes.set(name, size)
    }
    return sizes
  }

  async read(name: string) {
    return await (await this.folder.getFileHandle(name)).getFile()
  }

  async write(name: string, bytes: Uint8Array<ArrayBuffer>) {
    const handle = await this.folder.getFileHandle(name, { create: true })
    const access = await (
      handle as unknown as {
        createSyncAccessHandle(): Promise<SyncAccessHandle>
      }
    ).createSyncAccessHandle()
    try {
      access.truncate(0)
      if (access.write(bytes) !== bytes.length) {
        throw new Error("There is not enough space on this device")
      }
      access.flush()
    } finally {
      access.close()
    }
  }

  async remove(name: string) {
    await this.folder.removeEntry(name)
  }
}

export async function deleteBrowserFiles() {
  if (storageBuckets) {
    await storageBuckets.delete(BUCKET)
    return
  }
  const root = await navigator.storage.getDirectory()
  await root.removeEntry("models", { recursive: true }).catch((e) => {
    if ((e as Error).name !== "NotFoundError") throw e
  })
}
