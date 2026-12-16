import type { ChannelService } from "./channels.js"
import type { DatabaseService } from "./database.js"
import type { ProfileService } from "./profiles.js"
import type { WorkspaceService } from "./workspaces.js"

import type { Zerno } from "zerno-core"
import type { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"

export class Service {
  public readonly zerno: Zerno
  public readonly profiles: ProfileService
  public readonly workspaces: WorkspaceService
  public readonly channels: ChannelService
  public readonly database: DatabaseService
  public readonly relays: WebSocketNetworkAdapter[]

  constructor(
    zerno: Zerno,
    profiles: ProfileService,
    workspaces: WorkspaceService,
    channels: ChannelService,
    database: DatabaseService,
    relays: WebSocketNetworkAdapter[]
  ) {
    this.zerno = zerno
    this.profiles = profiles
    this.workspaces = workspaces
    this.channels = channels
    this.database = database
    this.relays = relays
  }
}
