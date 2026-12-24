import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import type { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"

import { BoardService } from "./boards.js"
import { ChannelListService } from "./channel-list.js"
import { ChannelService, type ZernoChannel } from "./channels.js"
import { ContentService } from "./contents.js"
import { DatabaseService } from "./database.js"
import { DraftService } from "./drafts.js"
import { FileService } from "./files.js"
import { MessageService } from "./messages.js"
import { NoteService } from "./notes.js"
import { ProfileService } from "./profiles.js"
import { StorageService } from "./storage.js"
import { WorkspaceService, type ZernoWorkspace } from "./workspaces.js"

/**
 * - `lost`: the browser threw away what was stored here, as it does with a
 *   database that a crash of the computer broke
 * - `removed`: another device removed this one
 */
export type AccountProblem = "lost" | "removed"

export interface ServiceOptions {
  zerno: Zerno
  relays: WebSocketNetworkAdapter[]
  storage: IndexedDBStorageAdapter
}

export class Service {
  public readonly zerno: Zerno
  public readonly relays: WebSocketNetworkAdapter[]

  public readonly contents: ContentService
  public readonly profiles: ProfileService
  public readonly workspaces: WorkspaceService
  public readonly channelList: ChannelListService
  public readonly drafts: DraftService
  public readonly channels: ChannelService
  public readonly files: FileService
  public readonly messages: MessageService
  public readonly notes: NoteService
  public readonly boards: BoardService
  public readonly database: DatabaseService
  private readonly stored: StorageService

  constructor({ zerno, relays, storage }: ServiceOptions) {
    this.zerno = zerno
    this.relays = relays
    this.stored = new StorageService(storage)
    this.contents = new ContentService(zerno)
    this.profiles = new ProfileService(zerno, this.contents)
    this.workspaces = new WorkspaceService(zerno, this.profiles)
    this.channelList = new ChannelListService()
    this.drafts = new DraftService()
    this.channels = new ChannelService(zerno, this.contents)
    this.files = new FileService(zerno, relays, this.stored, this.contents)
    this.messages = new MessageService(zerno, this.files, this.contents)
    this.notes = new NoteService(zerno, this.contents, this.stored)
    this.boards = new BoardService()
    this.database = new DatabaseService(zerno, this.stored, this.contents)
  }

  /** Frees the place of what was deleted long ago */
  async eraseRemoved(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const channels: DocHandle<ZernoChannel>[] = []
    for (const url of workspace.fullDoc().channels) {
      const channel = this.zerno.documents.get<ZernoChannel>(url)
      if (channel) channels.push(channel)
    }
    await this.notes.eraseRemoved(channels)
  }

  /** Why the account cannot open on this device, if it cannot */
  async accountProblem(
    workspace: AutomergeUrl
  ): Promise<AccountProblem | undefined> {
    const { accounts, identity } = this.zerno
    const mine = await accounts.mine()
    for (const account of mine) {
      if ((await accounts.devices(account)).includes(identity.id)) return
    }
    if (mine.length > 0) return "removed"
    const { pieces } = await this.stored.measureDocument(workspace)
    return pieces === 0 ? "lost" : undefined
  }

  /** Brings the data of this account to the version of this build */
  async migrate(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    await this.workspaces.documents.migrate(workspace)
    const { account, channels } = workspace.fullDoc()
    for (const url of channels) await this.channels.migrate(url, account)
  }
}
