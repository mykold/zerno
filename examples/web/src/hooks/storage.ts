import { useCallback, useEffect, useState, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocHandles, useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useChannelAccounts } from "@/hooks/accounts"
import { isDesktopApp } from "@/lib/desktop"
import {
  isLarge,
  type KeptFile,
  type ZernoChannel,
  type ZernoLargeFile,
} from "@/service"

// A page of messages that is not on this device may never come
const SEARCH_TIMEOUT = 10_000 /* ms */

/** The message that a file on this device belongs to */
export interface FileOrigin {
  channelUrl: AutomergeUrl
  messageId: string
  createdAt: number
  file: ZernoLargeFile
}

export interface StoredFile extends KeptFile {
  /** `undefined` until it is found, or when nobody has the message any more */
  origin?: FileOrigin
}

// MARK: useStorage

export interface StorageUse {
  files: KeptFile[]
  /** Copies of opened files */
  temporary: number /* bytes */
  /** `undefined` in the desktop app, its data is not in the browser */
  other: number | undefined /* bytes */
}

/** What takes up the place on this device, `undefined` until it is known */
export function useStorage() {
  const { largeFiles } = useAppContext().service
  const [use, setUse] = useState<StorageUse>()
  const [reads, setReads] = useState(0)
  const loaded = useSyncExternalStore(
    useCallback((onChange) => largeFiles.onChange(onChange), [largeFiles]),
    () => largeFiles.countLoaded()
  )

  useEffect(() => {
    const read = async () => {
      const files = await largeFiles.list()
      const temporary = await largeFiles.temporarySize()
      let other: number | undefined
      if (!isDesktopApp) {
        const { usage = 0 } = await navigator.storage.estimate()
        let large = temporary
        for (const { size } of files) large += size
        other = Math.max(0, usage - large)
      }
      files.sort((a, b) => b.size - a.size)
      setUse({ files, temporary, other })
    }
    read().catch((e: Error) =>
      toast.error("Could not read the storage", { description: e.message })
    )
  }, [largeFiles, reads, loaded])

  return { use, refresh: () => setReads((reads) => reads + 1) }
}

// MARK: useStoredFiles

/** Looks for the messages of the files, those not found yet have no `origin` */
export function useStoredFiles(kept: KeptFile[]): {
  files: StoredFile[]
  isDone: boolean
} {
  const { service, workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const accounts = useChannelAccounts()
  const handles = useDocHandles<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const [origins, setOrigins] = useState(new Map<string, FileOrigin>())
  const [doneFor, setDoneFor] = useState<KeptFile[]>()

  useEffect(() => {
    const stop = new AbortController()
    const signal = AbortSignal.any([
      stop.signal,
      AbortSignal.timeout(SEARCH_TIMEOUT),
    ])
    const missing = new Set(kept.flatMap(({ ids }) => ids))
    const run = async () => {
      const channels = [...handles.values()].filter((h) => h !== undefined)
      for await (const { found } of service.messages.search({
        channels,
        accounts,
        matches: ({ files = [] }) => files.some(({ id }) => missing.has(id)),
        signal,
      })) {
        if (stop.signal.aborted) return
        const added: [string, FileOrigin][] = []
        for (const { channelUrl, message } of found) {
          const { id: messageId, createdAt, files = [] } = message
          for (const file of files) {
            if (!isLarge(file) || !missing.delete(file.id)) continue
            added.push([file.id, { channelUrl, messageId, createdAt, file }])
          }
        }
        if (added.length > 0) {
          setOrigins((origins) => new Map([...origins, ...added]))
        }
        if (missing.size === 0) break
      }
    }
    run()
      .catch((e: Error) => {
        if (!signal.aborted) console.error("Could not find the messages", e)
      })
      .finally(() => {
        if (!stop.signal.aborted) setDoneFor(kept)
      })
    return () => stop.abort()
  }, [service, handles, accounts, kept])

  const files: StoredFile[] = []
  for (const file of kept) {
    const id = file.ids.find((id) => origins.has(id))
    files.push({ ...file, origin: id ? origins.get(id) : undefined })
  }
  return { files, isDone: doneFor === kept }
}

// MARK: useServerCopies

export interface ServerCopies {
  /** The first day when the server deletes one of them */
  until: number | undefined
  /** Those that the server deleted already */
  lost: StoredFile[]
  /** The server did not answer */
  isUnknown: boolean
}

/** Whether the files could be loaded again, `undefined` until it is known */
export function useServerCopies(files: StoredFile[]): ServerCopies | undefined {
  const { service } = useAppContext()
  const [copies, setCopies] = useState<ServerCopies>()

  useEffect(() => {
    let isMounted = true
    const ask = async () => {
      const copies: ServerCopies = {
        until: undefined,
        lost: [],
        isUnknown: false,
      }
      await Promise.all(
        files.map(async (stored) => {
          if (!stored.origin) return
          try {
            const { channelUrl, file } = stored.origin
            const channel = await service.channels.find(channelUrl)
            const until = await service.largeFiles.storedUntil(file, channel)
            if (until === undefined) copies.lost.push(stored)
            else copies.until = Math.min(copies.until ?? until, until)
          } catch {
            copies.isUnknown = true
          }
        })
      )
      if (isMounted) setCopies(copies)
    }
    ask()
    return () => {
      isMounted = false
    }
  }, [service, files])

  return copies
}
