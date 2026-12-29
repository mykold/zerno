import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"

import { BoardService } from "./boards.js"
import { ChannelListService } from "./channel-list.js"
import { ChannelService, type ZernoChannel } from "./channels.js"
import { ContentService } from "./contents.js"
import { DatabaseService } from "./database.js"
import { DraftService } from "./drafts.js"
import { EventService } from "./events.js"
import { FileStoreService } from "./file-stores.js"
import { FileService } from "./files.js"
import { LargeFileService } from "./large-files.js"
import { MessageService } from "./messages.js"
import { NoteService } from "./notes.js"
import { OutboxService } from "./outbox.js"
import { ProfileService } from "./profiles.js"
import { PushAddressService } from "./push-address.js"
import { PushService } from "./push.js"
import { StickerService } from "./stickers.js"
import { ThemeService } from "./themes.js"
import { SealedFiles } from "../lib/sealed-files/sealed-files.js"
import { shareLists } from "../upgrades/share-lists.js"
import { StorageService, type AppStorage } from "./storage.js"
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
  storage: AppStorage
  /** Where `push-proxy.js` can be */
  proxyUrls?: string[]
  /** Where `file-store.js` can be */
  storeUrls?: string[]
  /** Whether this device can go to a store of a channel */
  allowsStore?: (url: string) => boolean
  /** Whether your devices can connect to each other */
  allowsDirect?: () => boolean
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
  public readonly largeFiles: LargeFileService
  public readonly stickers: StickerService
  public readonly themes: ThemeService
  public readonly outbox: OutboxService
  public readonly push: PushService
  public readonly pushAddress: PushAddressService
  public readonly messages: MessageService
  public readonly notes: NoteService
  public readonly boards: BoardService
  public readonly events: EventService
  public readonly database: DatabaseService
  private readonly stored: StorageService

  constructor(options: ServiceOptions) {
    const { zerno, relays, storage, proxyUrls = [], storeUrls = [] } = options
    this.zerno = zerno
    this.relays = relays
    this.stored = new StorageService(storage)
    this.contents = new ContentService(zerno)
    this.profiles = new ProfileService(zerno, this.contents)
    this.workspaces = new WorkspaceService(zerno, this.profiles)
    this.channelList = new ChannelListService()
    this.drafts = new DraftService()
    this.channels = new ChannelService(zerno, this.contents)
    const sealed = new SealedFiles(storeUrls)
    const stores = new FileStoreService(options.allowsStore ?? (() => false))
    this.files = new FileService(
      zerno,
      relays,
      this.stored,
      this.contents,
      sealed,
      stores
    )
    this.largeFiles = new LargeFileService(
      zerno,
      this.files,
      this.contents,
      sealed,
      stores,
      options.allowsDirect ?? (() => false)
    )
    this.stickers = new StickerService(
      zerno,
      this.files,
      this.contents,
      this.channels
    )
    this.themes = new ThemeService(this.files, this.channels)
    this.outbox = new OutboxService(zerno)
    this.notes = new NoteService(zerno, this.contents, this.stored)
    this.push = new PushService({
      zerno,
      contents: this.contents,
      notes: this.notes,
      outbox: this.outbox,
      proxyUrls,
    })
    this.pushAddress = new PushAddressService(zerno, this.contents)
    this.messages = new MessageService(
      zerno,
      this.files,
      this.contents,
      this.outbox,
      this.push
    )
    this.boards = new BoardService()
    this.events = new EventService(zerno, this.contents)
    this.database = new DatabaseService(zerno, this.stored, this.contents)
  }

  /** Frees the place of what was deleted long ago */
  async eraseRemoved(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const channels: DocHandle<ZernoChannel>[] = []
    for (const url of workspace.fullDoc().channelUrls) {
      const channel = this.zerno.documents.get<ZernoChannel>(url)
      if (channel) channels.push(channel)
    }
    await this.notes.eraseRemoved(channels)
  }

  /** Lets your other devices change what this one wrote */
  async shareLists(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const { zerno, contents } = this
    await shareLists({ zerno, contents, workspace })
  }

  /** Why the account cannot open on this device, if it cannot */
  async accountProblem(
    workspaceUrl: AutomergeUrl
  ): Promise<AccountProblem | undefined> {
    const { accounts, identity } = this.zerno
    const mine = await accounts.mine()
    for (const account of mine) {
      if ((await accounts.devices(account)).includes(identity.id)) return
    }
    if (mine.length > 0) return "removed"
    const { pieces } = await this.stored.measureDocument(workspaceUrl)
    return pieces === 0 ? "lost" : undefined
  }

  /** Upgrades the channels that this account administers */
  async migrateChannels(workspace: DocHandle<ZernoWorkspace>): Promise<void> {
    const { account, channelUrls } = workspace.fullDoc()
    for (const channelUrl of channelUrls) {
      await this.channels.migrate(channelUrl, account)
    }
  }
}
