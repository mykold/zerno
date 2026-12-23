import {
  parseAutomergeUrl,
  stringifyAutomergeUrl,
  type AutomergeUrl,
  type BinaryDocumentId,
} from "@automerge/automerge-repo"
import type { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"
import * as Automerge from "@automerge/automerge"
import { fromHex, toHex, type DocHandle, type Zerno } from "zerno-core"

import type { ZernoChannel } from "./channels.js"
import {
  contentOf,
  type ChannelContent,
  type ContentService,
  type ZernoIndex,
  type ZernoShared,
} from "./contents.js"
import type { ZernoFile } from "./files.js"
import type { ZernoMessageList } from "./messages.js"
import type { ZernoNote } from "./notes.js"
import type { ZernoProfile } from "./profiles.js"
import type { ZernoWorkspace } from "./workspaces.js"

// Keys of a document look like
// `subduction/v1/<store>/trees/<document>/<incarnation>/<commits|fragments>/<part>/<head>`
const DOCUMENT_KEY = /^subduction\/v1\/\w+\/trees\/(\w+)\//

// A document is on this device already, so it opens at once or has no keys
const OPEN_TIMEOUT = 5_000 /* ms */

const KEYHIVE_NAMES: Record<string, string> = {
  "keyhive/archive": "Who has access to what",
  "keyhive/events": "New access changes",
  "keyhive/prekey-secrets": "Secret keys for reading",
  "keyhive/signing-key": "Secret key of this device",
}

interface StoredSize {
  size: number /* bytes */
  /** Changes are stored one by one first, later many in one piece */
  pieces: number
}

interface EntryBase extends StoredSize {
  id: string
  /** The rest is history, deleted contents and encryption */
  used: number /* bytes */
}

/** A document on this device, or a part of keyhive's data */
export type DatabaseEntry = EntryBase &
  (
    | { kind: "messages"; url: AutomergeUrl; author: string; count: number }
    | { kind: "files"; url: AutomergeUrl; files: ZernoFile[] }
    | { kind: "channel"; url: AutomergeUrl }
    | { kind: "note"; url: AutomergeUrl; title: string }
    | { kind: "workspace"; url: AutomergeUrl }
    | { kind: "profile"; url: AutomergeUrl; account: string }
    | { kind: "unknown"; url: AutomergeUrl }
    | { kind: "access"; name: string }
  )

export interface DatabaseGroup {
  id: string
  name: string
  size: number /* bytes */
  used: number /* bytes */
  entries: DatabaseEntry[] /* largest first */
}

export interface OpenedDocument {
  content: unknown
  changes: number
  /** With its history, before encryption */
  decryptedSize: number /* bytes */
}

function documentKey(url: AutomergeUrl): string {
  return toHex(parseAutomergeUrl(url).binaryDocumentId)
}

function documentUrl(key: string): AutomergeUrl {
  return stringifyAutomergeUrl({
    documentId: fromHex(key) as BinaryDocumentId,
  })
}

/** Roughly what the value would take on its own */
function contentSize(value: unknown): number {
  if (typeof value === "string") return value.length
  if (typeof value !== "object" || value === null) return 8
  if (value instanceof Uint8Array) return value.length
  let size = 0
  for (const [name, field] of Object.entries(value)) {
    if (!Array.isArray(value)) size += name.length
    size += contentSize(field)
  }
  return size
}

function toGroup(
  id: string,
  name: string,
  entries: DatabaseEntry[]
): DatabaseGroup {
  let size = 0
  let used = 0
  for (const entry of entries) {
    // Texts that repeat are stored compressed, so they may take less
    entry.used = Math.min(entry.used, entry.size)
    size += entry.size
    used += entry.used
  }
  entries.sort((a, b) => b.size - a.size)
  return { id, name, size, used, entries }
}

/** Shows what is stored on this device, never changes it */
export class DatabaseService {
  private readonly zerno: Zerno
  private readonly storage: IndexedDBStorageAdapter
  private readonly contents: ContentService

  constructor(
    zerno: Zerno,
    storage: IndexedDBStorageAdapter,
    contents: ContentService
  ) {
    this.zerno = zerno
    this.storage = storage
    this.contents = contents
  }

  /** Everything stored, by channel, largest first */
  async read(workspace: DocHandle<ZernoWorkspace>): Promise<DatabaseGroup[]> {
    const documents = new Map<string, StoredSize>()
    const prefixes = new Map<string /* document */, string>()
    const keyhive = new Map<string, StoredSize>()
    for (const key of await this.storage.list("")) {
      const document = DOCUMENT_KEY.exec(key)
      if (document) {
        prefixes.set(document[1], document[0])
      } else if (key.startsWith("keyhive/")) {
        const name = key.split("/").slice(0, 2).join("/")
        keyhive.set(name, { size: 0, pieces: 0 })
      }
    }
    // One by one: all the photos at once may not fit in memory
    for (const [id, prefix] of prefixes) {
      documents.set(id, await this.measure(prefix))
    }
    for (const name of keyhive.keys()) {
      keyhive.set(name, await this.measure(name))
    }

    const groups: DatabaseGroup[] = []
    const profiles = await this.readProfiles(workspace, documents)
    if (profiles.length > 0) {
      groups.push(toGroup("profiles", "Profiles", profiles))
    }
    for (const url of workspace.fullDoc().channels) {
      const group = await this.readChannel(url, documents)
      if (group) groups.push(group)
    }

    const workspaceSize = this.take(workspace.url, documents)
    if (workspaceSize) {
      groups.push(
        toGroup("workspace", "Your workspace", [
          {
            ...workspaceSize,
            used: contentSize(workspace.fullDoc()),
            id: workspace.url,
            kind: "workspace",
            url: workspace.url,
          },
        ])
      )
    }

    const access: DatabaseEntry[] = []
    for (const [id, size] of keyhive) {
      access.push({
        ...size,
        used: size.size,
        id,
        kind: "access",
        name: KEYHIVE_NAMES[id] ?? id,
      })
    }
    groups.push(toGroup("access", "Access and keys", access))

    const unknown: DatabaseEntry[] = []
    for (const [key, size] of documents) {
      const url = documentUrl(key)
      unknown.push({ ...size, used: 0, id: url, kind: "unknown", url })
    }
    if (unknown.length > 0) {
      groups.push(toGroup("unknown", "Not in any channel", unknown))
    }
    return groups.sort((a, b) => b.size - a.size)
  }

  /** `undefined` when this device has no keys for the document */
  async open(url: AutomergeUrl): Promise<OpenedDocument | undefined> {
    const doc = await this.find<unknown>(url)
    if (!doc) return undefined
    return {
      content: doc,
      changes: Automerge.stats(doc).numChanges,
      decryptedSize: Automerge.save(doc).length,
    }
  }

  private async readProfiles(
    workspace: DocHandle<ZernoWorkspace>,
    documents: Map<string, StoredSize>
  ): Promise<DatabaseEntry[]> {
    const { account, profile, channels } = workspace.fullDoc()
    const owners = new Map<AutomergeUrl, string /* Account id */>()
    if (profile) owners.set(profile, account)
    for (const url of channels) {
      if (!documents.has(documentKey(url))) continue
      const channel = await this.findChannel(url)
      if (!channel) continue
      for (const [id, url] of Object.entries(channel.profiles)) {
        owners.set(url, id)
      }
    }

    const entries: DatabaseEntry[] = []
    for (const [url, account] of owners) {
      const size = this.take(url, documents)
      if (!size) continue
      const doc = await this.find<ZernoProfile>(url)
      entries.push({
        ...size,
        used: doc ? contentSize(doc) : 0,
        id: url,
        kind: "profile",
        url,
        account,
      })
    }
    return entries
  }

  private async readChannel(
    url: AutomergeUrl,
    documents: Map<string, StoredSize>
  ): Promise<DatabaseGroup | undefined> {
    const channelSize = this.take(url, documents)
    if (!channelSize) return undefined
    const channel = await this.findChannel(url)
    const entries: DatabaseEntry[] = [
      {
        ...channelSize,
        used: channel ? contentSize(channel.doc) : 0,
        id: url,
        kind: "channel",
        url,
      },
    ]
    if (!channel) return toGroup(url, "Channel without access", entries)

    for (const url of channel.parts) {
      const size = this.take(url, documents)
      if (!size) continue
      const part = await this.find(url)
      const used = part ? contentSize(part) : 0
      entries.push({ ...size, used, id: url, kind: "channel", url })
    }

    for (const url of Object.keys(channel.notes) as AutomergeUrl[]) {
      const size = this.take(url, documents)
      if (!size) continue
      const note = await this.find<ZernoNote>(url)
      entries.push({
        ...size,
        used: note ? contentSize(note) : 0,
        id: url,
        kind: "note",
        url,
        title: note?.title ?? "",
      })
    }

    const filesOf = new Map<AutomergeUrl /* ZernoFileList */, ZernoFile[]>()
    for (const list of Object.values(channel.files)) {
      filesOf.set(list, [])
    }

    for (const newest of Object.values(channel.messages)) {
      let next: AutomergeUrl | undefined = newest
      while (next) {
        const listUrl: AutomergeUrl = next
        const size = this.take(listUrl, documents)
        if (!size) break
        const list = await this.find<ZernoMessageList>(listUrl)
        if (!list) {
          entries.push({
            ...size,
            used: 0,
            id: listUrl,
            kind: "unknown",
            url: listUrl,
          })
          break
        }
        entries.push({
          ...size,
          used: contentSize(list),
          id: listUrl,
          kind: "messages",
          url: listUrl,
          author: list.author,
          count: list.messages.length,
        })
        for (const message of list.messages) {
          for (const file of message.files ?? []) {
            const files = filesOf.get(file.list) ?? []
            files.push(file)
            filesOf.set(file.list, files)
          }
        }
        next = list.previous
      }
    }

    for (const [listUrl, files] of filesOf) {
      const size = this.take(listUrl, documents)
      if (!size) continue
      let used = 0
      for (const file of files) used += file.size
      entries.push({
        ...size,
        used,
        id: listUrl,
        kind: "files",
        url: listUrl,
        files,
      })
    }
    return toGroup(url, `#${channel.doc.name}`, entries)
  }

  private async findChannel(url: AutomergeUrl): Promise<
    | (ChannelContent & {
        doc: ZernoChannel
        /** The documents that say what is in it */
        parts: AutomergeUrl[]
      })
    | undefined
  > {
    const doc = await this.find<ZernoChannel>(url)
    if (!doc) return undefined
    const indexes = await this.contents.indexes(doc)
    const found = new Map<AutomergeUrl, ZernoIndex | undefined>()
    for (const { url } of indexes) {
      found.set(url, await this.find<ZernoIndex>(url))
    }
    const parts = [...found.keys()]
    if (doc.shared) parts.push(doc.shared)
    if (doc.previous) parts.push(doc.previous)
    const content = contentOf({
      channel: doc,
      shared: doc.shared && (await this.find<ZernoShared>(doc.shared)),
      indexes,
      find: (url) => found.get(url),
    })
    return { ...content, doc, parts }
  }

  private async measure(prefix: string): Promise<StoredSize> {
    let size = 0
    let pieces = 0
    for (const [key, bytes] of await this.storage.loadPrefix(prefix)) {
      size += bytes.length
      // Each piece has its signature under a second key
      if (!key.includes("/signed/")) pieces++
    }
    return { size, pieces }
  }

  /** Takes the document out of `documents`, so what is left has no place */
  private take(
    url: AutomergeUrl,
    documents: Map<string, StoredSize>
  ): StoredSize | undefined {
    const key = documentKey(url)
    const size = documents.get(key)
    documents.delete(key)
    return size
  }

  /** `undefined` when there are no keys, such as after losing access */
  private async find<T>(
    url: AutomergeUrl
  ): Promise<Automerge.Doc<T> | undefined> {
    try {
      const handle = await this.zerno.documents.find<T>(url, {
        signal: AbortSignal.timeout(OPEN_TIMEOUT),
      })
      return handle.fullDoc() as Automerge.Doc<T>
    } catch {
      return undefined
    }
  }
}
