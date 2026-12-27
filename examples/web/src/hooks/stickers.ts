import { useCallback, useMemo, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocSelector, useDocuments } from "zerno-react"

import { useAppContext } from "@/app-context"
import { UNDO_MS, useChannelContent } from "@/hooks/channels"
import {
  isSticker,
  type ZernoFile,
  type ZernoStickerFile,
  type ZernoStickerList,
} from "@/service"

// MARK: useMyStickers

/** The stickers that you keep, the newest first */
export function useMyStickers(): ZernoStickerFile[] {
  const { workspace } = useAppContext()
  const stickers = useDocSelector(workspace, (d) => d.stickers)
  return useMemo(() => (stickers ?? []).filter(isSticker).reverse(), [stickers])
}

// MARK: useUnsentSticker

/** Picked for the next message and not sent yet */
export interface UnsentSticker {
  hash: string
  /** One that comes with the app has an address */
  picture: ZernoStickerFile | string
  /** The sticker may have to be stored in the channel first */
  load: () => Promise<ZernoFile>
}

// Survives a visit to another channel, like the unsent files
const unsent = new Map<AutomergeUrl /* channel */, UnsentSticker | undefined>()

export function useUnsentSticker(channelUrl: AutomergeUrl) {
  const [sticker, setSticker] = useState(() => unsent.get(channelUrl))
  const change = (next: UnsentSticker | undefined) => {
    unsent.set(channelUrl, next)
    setSticker(next)
  }
  return [sticker, change] as const
}

// MARK: useToggleMySticker

/** Adds the sticker to yours, or takes it out of them */
export function useToggleMySticker() {
  const { service, workspace } = useAppContext()

  return useCallback(
    async (file: ZernoStickerFile) => {
      const mine = workspace
        .fullDoc()
        .stickers?.find(({ sticker }) => sticker === file.sticker)
      try {
        if (mine) {
          const removed = structuredClone(mine)
          await service.stickers.forget({ workspace, sticker: file.sticker })
          toast("Removed from my stickers", {
            duration: UNDO_MS,
            action: {
              label: "Undo",
              onClick: () =>
                service.stickers.keepAgain({ workspace, file: removed }),
            },
          })
          return
        }
        const copy = await service.files.copy(file)
        await service.stickers.keep({ workspace, file: copy })
        toast.success("Added to my stickers")
      } catch (e) {
        toast.error("Could not change my stickers", {
          description: (e as Error).message,
        })
      }
    },
    [service, workspace]
  )
}

// MARK: useChannelStickers

const NO_LISTS: AutomergeUrl[] = []

export interface ChannelSticker {
  file: ZernoStickerFile
  /** This device added it, and can take it back */
  isOwn: boolean
}

/**
 * What was sent in the channel as a sticker, the newest first. Only the last two
 * lists of everyone, from 50 to 100 stickers of each: they load with their bytes
 */
export function useChannelStickers(
  channelUrl: AutomergeUrl
): ChannelSticker[] | undefined {
  const { service } = useAppContext()
  const content = useChannelContent(channelUrl)
  const newestUrls = useMemo(
    () => (content ? Object.values(content.stickers) : NO_LISTS),
    [content]
  )
  const [newest] = useDocuments<ZernoStickerList>(newestUrls, {
    suspense: false,
  })
  const previousUrls = useMemo(() => {
    const urls: AutomergeUrl[] = []
    for (const { previous } of newest.values()) {
      if (previous) urls.push(previous)
    }
    return urls
  }, [newest])
  const [previous] = useDocuments<ZernoStickerList>(previousUrls, {
    suspense: false,
  })

  const ownUrl = content?.stickers[service.zerno.identity.id]
  return useMemo(() => {
    if (!content) return undefined
    const stickers = new Map<string, ChannelSticker>()
    const add = (list: ZernoStickerList, isOwn: boolean) => {
      for (const file of [...list.stickers].reverse()) {
        if (!isSticker(file) || stickers.has(file.sticker)) continue
        stickers.set(file.sticker, { file, isOwn })
      }
    }
    // Its own first, so one that others have too can be taken back
    const own = ownUrl && newest.get(ownUrl)
    if (own) {
      add(own, true)
      const before = own.previous && previous.get(own.previous)
      if (before) add(before, true)
    }
    for (const lists of [newest, previous]) {
      for (const list of lists.values()) add(list, false)
    }
    return [...stickers.values()]
  }, [content, ownUrl, newest, previous])
}
