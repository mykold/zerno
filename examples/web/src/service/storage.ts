import { parseAutomergeUrl } from "@automerge/automerge-repo"
import type { KeyhiveBackendOptions } from "@automerge/automerge-repo-keyhive"
import { toHex, type AutomergeUrl } from "zerno-core"

// `subduction/v1/<store>/trees/<document>/<incarnation>/<commits|fragments>/<part>/<head>`
const DOCUMENT_KEY = /^(subduction\/v1\/\w+\/trees\/)(\w+)\//

/** The database of the browser, or a file of the desktop app */
export type AppStorage = NonNullable<KeyhiveBackendOptions["storage"]>

export interface StoredSize {
  size: number /* bytes */
  /** Changes are stored one by one first, later many in one piece */
  pieces: number
}

/** The name a document has on the disk */
export function storedId(url: AutomergeUrl): string {
  return toHex(parseAutomergeUrl(url).binaryDocumentId)
}

/** What subduction and keyhive keep on this device. Never asks the relay */
export class StorageService {
  private readonly storage: AppStorage
  private root?: Promise<string | undefined>

  constructor(storage: AppStorage) {
    this.storage = storage
  }

  /** The keys of everything stored, by document and by part of keyhive */
  async prefixes(): Promise<{
    documents: Map<string, string>
    keyhive: Set<string>
  }> {
    const documents = new Map<string, string>()
    const keyhive = new Set<string>()
    for (const key of await this.storage.list("")) {
      const match = DOCUMENT_KEY.exec(key)
      if (match) documents.set(match[2], match[0])
      else if (key.startsWith("keyhive/")) {
        keyhive.add(key.split("/").slice(0, 2).join("/"))
      }
    }
    return { documents, keyhive }
  }

  async measure(prefix: string): Promise<StoredSize> {
    let size = 0
    let pieces = 0
    for (const [key, bytes] of await this.storage.loadPrefix(prefix)) {
      size += bytes.length
      // Each piece has its signature under a second key
      if (!key.includes("/signed/")) pieces++
    }
    return { size, pieces }
  }

  async measureDocument(url: AutomergeUrl): Promise<StoredSize> {
    this.root ??= this.findRoot()
    const root = await this.root
    if (!root) return { size: 0, pieces: 0 }
    return await this.measure(`${root}${storedId(url)}/`)
  }

  /** The same for all documents of this device */
  private async findRoot(): Promise<string | undefined> {
    for (const key of await this.storage.list("subduction/v1/")) {
      const match = DOCUMENT_KEY.exec(key)
      if (match) return match[1]
    }
    return undefined
  }
}
