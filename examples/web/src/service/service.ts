import type { DocHandle, Zerno } from "zerno-core"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import type { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"

import { ChannelService } from "./channels.js"
import { ContentService } from "./contents.js"
import { DatabaseService } from "./database.js"
import { DraftService } from "./drafts.js"
import { FileService } from "./files.js"
import { MessageService } from "./messages.js"
import { NoteService } from "./notes.js"
import { ProfileService } from "./profiles.js"
import { WorkspaceService, type ZernoWorkspace } from "./workspaces.js"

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
  public readonly drafts: DraftService
  public readonly channels: ChannelService
  public readonly files: FileService
  public readonly messages: MessageService
  public readonly notes: NoteService
  public readonly database: DatabaseService

  constructor({ zerno, relays, storage }: ServiceOptions) {
    this.zerno = zerno
    this.relays = relays
    this.contents = new ContentService(zerno)
    this.profiles = new ProfileService(zerno, this.contents)
    this.workspaces = new WorkspaceService(zerno, this.profiles)
    this.drafts = new DraftService()
    this.channels = new ChannelService(zerno, this.contents)
    this.files = new FileService(zerno, relays, storage, this.contents)
    this.messages = new MessageService(zerno, this.files, this.contents)
    this.notes = new NoteService(zerno, this.contents)
    this.database = new DatabaseService(zerno, storage, this.contents)
  }

  /** Brings the data of this account to the version of this build */
  async migrate(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    await this.workspaces.documents.migrate(workspace)
    const { account, channels } = workspace.fullDoc()
    for (const url of channels) await this.channels.migrate(url, account)
  }
}
