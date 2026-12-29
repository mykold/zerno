import type { DocHandle } from "zerno-core"

import type { ZernoChannel } from "./channels.js"

export const MAX_FILE_STORES = 5

const LOCAL_HOSTS = ["localhost", "127.0.0.1"]

/** The address of a store as it is kept, `undefined` if it cannot be one */
export function parseStoreUrl(text: string): string | undefined {
  const trimmed = text.trim()
  const full = /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`
  if (!trimmed || !URL.canParse(full)) return undefined
  const { protocol, hostname, origin, pathname, username } = new URL(full)
  if (username) return undefined
  // A page on https reaches http only on the same computer
  if (protocol !== "https:" && !LOCAL_HOSTS.includes(hostname)) return undefined
  return origin + pathname.replace(/\/+$/, "")
}

/** Any client of an admin can write anything there */
export function fileStoresOf(channel: ZernoChannel): string[] {
  const urls = new Set<string>()
  const { fileStores } = channel
  if (!Array.isArray(fileStores)) return []
  for (const text of fileStores) {
    const url = parseStoreUrl(String(text))
    if (url) urls.add(url)
  }
  return [...urls].slice(0, MAX_FILE_STORES)
}

/**
 * Which stores this device uses. A store sees the address of whoever comes,
 * so those of a channel are used only after a yes
 */
export class FileStoreService {
  private readonly isAllowed: (url: string) => boolean

  constructor(isAllowed: (url: string) => boolean) {
    this.isAllowed = isAllowed
  }

  /** The stores of the channel that this device can use, the first is first */
  of(channel: DocHandle<ZernoChannel> | undefined): string[] {
    if (!channel) return []
    return fileStoresOf(channel.fullDoc()).filter(this.isAllowed)
  }
}
