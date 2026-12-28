import {
  BrowserFiles,
  deleteBrowserFiles,
  type ModelFiles,
} from "./model-files"
import { MODEL_VERSION } from "./packs"

// Only the page can call the desktop app, see `answer-files.ts`. Nothing here
// may import what is for the page: this is a part of the worker

export type FileCall =
  | { type: "list" }
  | { type: "load"; name: string }
  | { type: "save"; name: string; bytes: Uint8Array<ArrayBuffer> }
  | { type: "remove"; name: string }

export type FileAnswer = { call: number } & (
  { result: unknown } | { error: Error }
)

// MARK: AppFiles

const PREFIX = `${MODEL_VERSION}-`

/** Ordinary files of the desktop app, all versions in one folder */
export class AppFiles implements ModelFiles {
  private readonly ask: (call: FileCall) => Promise<unknown>

  private constructor(ask: (call: FileCall) => Promise<unknown>) {
    this.ask = ask
  }

  /** Deletes the models of other versions, takes in those from the browser */
  static async open(
    ask: (call: FileCall) => Promise<unknown>
  ): Promise<AppFiles> {
    const files = new AppFiles(ask)
    for (const [name] of await files.list()) {
      if (!name.startsWith(PREFIX)) await ask({ type: "remove", name })
    }

    // An older build of the app had no place for them
    const old = await BrowserFiles.open()
    const own = await files.sizes()
    for (const name of (await old.sizes()).keys()) {
      if (own.has(name)) continue
      const bytes = await (await old.read(name)).arrayBuffer()
      await files.write(name, new Uint8Array(bytes))
    }
    await deleteBrowserFiles()
    return files
  }

  private async list() {
    return (await this.ask({ type: "list" })) as [string, number][]
  }

  async sizes() {
    const sizes = new Map<string, number>()
    for (const [name, size] of await this.list()) {
      if (name.startsWith(PREFIX)) sizes.set(name.slice(PREFIX.length), size)
    }
    return sizes
  }

  async read(name: string) {
    const bytes = await this.ask({ type: "load", name: PREFIX + name })
    return new Blob([bytes as ArrayBuffer])
  }

  async write(name: string, bytes: Uint8Array<ArrayBuffer>) {
    await this.ask({ type: "save", name: PREFIX + name, bytes })
  }

  async remove(name: string) {
    await this.ask({ type: "remove", name: PREFIX + name })
  }
}
