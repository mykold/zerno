import {
  stringifyAutomergeUrl,
  type AutomergeUrl,
  type BinaryDocumentId,
} from "@automerge/automerge-repo"
import * as Automerge from "@automerge/automerge"
import { fromHex, type DocHandle, type Zerno } from "zerno-core"

import { filesIn } from "../lib/note-embeds.js"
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
import type { NoteKind, ZernoNote } from "./notes.js"
import { isOldChannel } from "./old-channels.js"
import type { ZernoProfile } from "./profiles.js"
import { storedId, type StorageService, type StoredSize } from "./storage.js"
import type { ZernoWorkspace } from "./workspaces.js"

// A document is on this device already, so it opens at once or has no keys
const OPEN_TIMEOUT = 5_000 /* ms */

const KEYHIVE_NAMES: Record<string, string> = {
  "keyhive/archive": "Who has access to what",
  "keyhive/events": "New access changes",
  "keyhive/prekey-secrets": "Secret keys for reading",
  "keyhive/signing-key": "Secret key of this device",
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
    | { kind: NoteKind; url: AutomergeUrl; title: string }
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
  private readonly storage: StorageService
  private readonly contents: ContentService

  constructor(zerno: Zerno, storage: StorageService, contents: ContentService) {
    this.zerno = zerno
    this.storage = storage
    this.contents = contents
  }

  /** Everything stored, by channel, largest first */
  async read(workspace: DocHandle<ZernoWorkspace>): Promise<DatabaseGroup[]> {
    const documents = new Map<string, StoredSize>()
    const keyhive = new Map<string, StoredSize>()
    const prefixes = await this.storage.prefixes()
    // One by one: all the photos at once may not fit in memory
    for (const [id, prefix] of prefixes.documents) {
      documents.set(id, await this.storage.measure(prefix))
    }
    for (const name of prefixes.keyhive) {
      keyhive.set(name, await this.storage.measure(name))
    }

    const groups: DatabaseGroup[] = []
    const profiles = await this.readProfiles(workspace, documents)
    if (profiles.length > 0) {
      groups.push(toGroup("profiles", "Profiles", profiles))
    }
    for (const url of workspace.fullDoc().channelUrls) {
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
    const { account, profileUrl, channelUrls } = workspace.fullDoc()
    const owners = new Map<AutomergeUrl, string /* Account id */>()
    owners.set(profileUrl, account)
    for (const url of channelUrls) {
      if (!documents.has(storedId(url))) continue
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

    for (const url of channel.partUrls) {
      const size = this.take(url, documents)
      if (!size) continue
      const part = await this.find(url)
      const used = part ? contentSize(part) : 0
      entries.push({ ...size, used, id: url, kind: "channel", url })
    }

    const files: ZernoFile[] = []
    for (const [key, info] of Object.entries(channel.notes)) {
      const url = key as AutomergeUrl
      const size = this.take(url, documents)
      if (!size) continue
      const note = await this.find<ZernoNote>(url)
      if (note) files.push(...filesIn(note.text))
      entries.push({
        ...size,
        used: note ? contentSize(note) : 0,
        id: url,
        kind: info.kind ?? "note",
        url,
        title: note?.title ?? "",
      })
    }

    for (const newestUrl of Object.values(channel.messages)) {
      const pages = await this.readMessages(newestUrl, documents)
      entries.push(...pages.entries)
      files.push(...pages.files)
    }
    const fileListUrls = [
      ...Object.values(channel.files),
      ...Object.values(channel.stickers),
    ]
    entries.push(...this.readFiles(files, fileListUrls, documents))
    return toGroup(url, `#${channel.doc.name}`, entries)
  }

  /** The pages of one device, the newest first, and the files in them */
  private async readMessages(
    newestUrl: AutomergeUrl,
    documents: Map<string, StoredSize>
  ): Promise<{ entries: DatabaseEntry[]; files: ZernoFile[] }> {
    const entries: DatabaseEntry[] = []
    const files: ZernoFile[] = []
    let url: AutomergeUrl | undefined = newestUrl
    while (url) {
      const size = this.take(url, documents)
      if (!size) break
      const list: ZernoMessageList | undefined = await this.find(url)
      if (!list) {
        entries.push({ ...size, used: 0, id: url, kind: "unknown", url })
        break
      }
      entries.push({
        ...size,
        used: contentSize(list),
        id: url,
        kind: "messages",
        url,
        author: list.author,
        count: list.messages.length,
      })
      for (const message of list.messages) files.push(...(message.files ?? []))
      url = list.previous
    }
    return { entries, files }
  }

  private readFiles(
    files: ZernoFile[],
    listUrls: AutomergeUrl[],
    documents: Map<string, StoredSize>
  ): DatabaseEntry[] {
    const filesOf = new Map<AutomergeUrl /* ZernoFileList */, ZernoFile[]>()
    for (const listUrl of listUrls) filesOf.set(listUrl, [])
    for (const file of files) {
      const inList = filesOf.get(file.list) ?? []
      // Many messages can have one sticker
      if (inList.some(({ id }) => id === file.id)) continue
      inList.push(file)
      filesOf.set(file.list, inList)
    }

    const entries: DatabaseEntry[] = []
    for (const [url, files] of filesOf) {
      const size = this.take(url, documents)
      if (!size) continue
      let used = 0
      for (const file of files) used += file.size
      entries.push({ ...size, used, id: url, kind: "files", url, files })
    }
    return entries
  }

  private async findChannel(url: AutomergeUrl): Promise<
    | (ChannelContent & {
        doc: ZernoChannel
        /** The documents that say what is in it */
        partUrls: AutomergeUrl[]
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
    const partUrls = [...found.keys()]
    let shared: ZernoShared | undefined
    if (!isOldChannel(doc)) {
      partUrls.push(doc.shared)
      shared = await this.find<ZernoShared>(doc.shared)
    }
    if (doc.previous) partUrls.push(doc.previous)
    const content = contentOf({
      channel: doc,
      shared,
      indexes,
      find: (url) => found.get(url),
    })
    return { ...content, doc, partUrls }
  }

  /** Takes the document out of `documents`, so what is left has no place */
  private take(
    url: AutomergeUrl,
    documents: Map<string, StoredSize>
  ): StoredSize | undefined {
    const key = storedId(url)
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
      return handle.fullDoc()
    } catch {
      return undefined
    }
  }
}
