import { Power } from "zerno-core"
import type { AutomergeUrl, DocHandle, Zerno } from "zerno-core"

import type { ChannelService, ZernoChannel } from "./channels.js"
import type { ContentService } from "./contents.js"
import {
  hasRoom,
  type FileService,
  type ZernoFile,
  type ZernoFileList,
  type ZernoUnsentFile,
} from "./files.js"
import type { ZernoWorkspace } from "./workspaces.js"

// All of a list loads at once, and the panel opens the newest of everyone
const MAX_STICKERS_PER_LIST = 50

/** The stickers that you keep, the same on all your devices */
export interface ZernoMyStickers {
  /** Missing until the first one. Their bytes are in the channel Saved */
  stickers?: ZernoFile[]
}

/**
 * What one device sent as stickers in a channel. A message only points here, so
 * sending one again costs nothing, and taking it out of `stickers` leaves the
 * bytes for the messages that have it
 */
export interface ZernoStickerList extends ZernoFileList {
  stickers: ZernoFile[]
  previous?: AutomergeUrl /* ZernoStickerList */
}

export class StickerService {
  private readonly zerno: Zerno
  private readonly files: FileService
  private readonly contents: ContentService
  private readonly channels: ChannelService
  private queue: Promise<unknown> = Promise.resolve()

  constructor(
    zerno: Zerno,
    files: FileService,
    contents: ContentService,
    channels: ChannelService
  ) {
    this.zerno = zerno
    this.files = files
    this.contents = contents
    this.channels = channels
  }

  /** One at a time: two at once would both start a list, or store it twice */
  private inTurn<T>(write: () => Promise<T>): Promise<T> {
    const result = this.queue.then(write)
    this.queue = result.catch(() => {})
    return result
  }

  /** Stores the sticker in the channel, unless this device did it before */
  save(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    file: ZernoUnsentFile
    onProgress?: (bytes: number) => void
  }): Promise<ZernoFile> {
    const { channel, author, file, onProgress } = args
    return this.inTurn(async () => {
      const sent = await this.findSent(channel, author, file.sticker!)
      if (sent) return sent

      const bytes = file.bytes as Uint8Array
      const list = await this.myList(channel, author, bytes.length)
      const saved = await this.files.write({
        list,
        file: { ...file, bytes },
        onProgress,
      })
      await addSticker(list, saved)
      return saved
    })
  }

  /** The sticker of another channel, to send it in this one */
  async copyTo(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    file: ZernoFile
  }): Promise<ZernoFile> {
    const { channel, author, file } = args
    const sent = await this.findSent(channel, author, file.sticker!)
    if (sent) return sent
    const copy = await this.files.copy(file)
    return await this.save({ channel, author, file: copy })
  }

  /** Takes it out of those that this device offers in the channel */
  async withdraw(args: {
    channel: DocHandle<ZernoChannel>
    author: string /* Account id */
    sticker: string
  }): Promise<void> {
    await this.inTurn(async () => {
      for await (const list of this.myLists(args.channel, args.author)) {
        if (!hasSticker(list.fullDoc().stickers, args.sticker)) continue
        await list.change((d) => removeSticker(d.stickers, args.sticker))
      }
    })
  }

  /** Offers it in the channel again, after {@link withdraw} */
  async offer(file: ZernoFile): Promise<void> {
    const list = await this.zerno.documents.find<ZernoStickerList>(file.list)
    await addSticker(list, file)
  }

  /** Adds it to your own ones */
  async keep(args: {
    workspace: DocHandle<ZernoWorkspace>
    file: ZernoUnsentFile
  }): Promise<void> {
    const { workspace, file } = args
    const channel = await this.channels.saved(workspace)
    const author = workspace.fullDoc().account
    await this.keepAgain({
      workspace,
      file: await this.save({ channel, author, file }),
    })
  }

  /** The same after {@link forget}, its bytes are still there */
  async keepAgain(args: {
    workspace: DocHandle<ZernoWorkspace>
    file: ZernoFile
  }): Promise<void> {
    const { workspace, file } = args
    await workspace.change((d) => {
      d.stickers ??= []
      if (hasSticker(d.stickers, file.sticker!)) return
      d.stickers.push(structuredClone(file))
    })
  }

  async forget(args: {
    workspace: DocHandle<ZernoWorkspace>
    sticker: string
  }): Promise<void> {
    const { workspace, sticker } = args
    if (!hasSticker(workspace.fullDoc().stickers ?? [], sticker)) return
    await workspace.change((d) => removeSticker(d.stickers!, sticker))
  }

  // Only in what this device wrote: someone else can put another picture
  // under the same hash
  private async findSent(
    channel: DocHandle<ZernoChannel>,
    author: string,
    sticker: string
  ): Promise<ZernoFile | undefined> {
    for await (const list of this.myLists(channel, author)) {
      const sent = list.fullDoc().stickers.find((s) => s.sticker === sticker)
      // An object of one document cannot be put into another
      if (sent) return structuredClone(sent)
    }
    return undefined
  }

  /** The lists of this device in the channel, the newest first */
  private async *myLists(
    channel: DocHandle<ZernoChannel>,
    author: string
  ): AsyncGenerator<DocHandle<ZernoStickerList>> {
    const index = await this.contents.index(channel, author)
    let url = index.fullDoc().stickers
    while (url) {
      const list: DocHandle<ZernoStickerList> =
        await this.zerno.documents.find<ZernoStickerList>(url)
      yield list
      url = list.fullDoc().previous
    }
  }

  /** The newest list of this device, a new one if `size` does not fit */
  private async myList(
    channel: DocHandle<ZernoChannel>,
    author: string,
    size: number
  ): Promise<DocHandle<ZernoStickerList>> {
    const index = await this.contents.index(channel, author)
    const initial: ZernoStickerList = { files: {}, stickers: [] }
    const previous = index.fullDoc().stickers
    if (previous) {
      const list = await this.zerno.documents.find<ZernoStickerList>(previous)
      if (hasRoom(list.fullDoc(), size, MAX_STICKERS_PER_LIST)) return list
      initial.previous = previous
    }

    const { group } = channel.fullDoc()
    const list = await this.zerno.documents.create(initial, {
      group,
      power: Power.read(),
    })
    await index.change((d) => (d.stickers = list.url))
    return list
  }
}

// An object of one document cannot be put into another
async function addSticker(list: DocHandle<ZernoStickerList>, file: ZernoFile) {
  await list.change((d) => {
    d.stickers.push(structuredClone(file))
  })
}

function hasSticker(stickers: ZernoFile[], sticker: string): boolean {
  return stickers.some((file) => file.sticker === sticker)
}

/** Its bytes stay, messages may point to them */
function removeSticker(stickers: ZernoFile[], sticker: string): void {
  for (let i = stickers.length - 1; i >= 0; i--) {
    if (stickers[i].sticker === sticker) stickers.splice(i, 1)
  }
}
