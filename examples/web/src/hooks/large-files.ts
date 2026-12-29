import { useEffect, useMemo, useRef, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocHandle, useDocHandles, useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import {
  isLarge,
  type Decide,
  type FileRequest,
  type ZernoChannel,
  type ZernoLargeFile,
} from "@/service"
import { onSettingsChange, settings, type LargeFilesLimit } from "@/settings"
import { formatSize } from "@/utilities"
import { useChannelAccounts, useDeviceOwners, useNames } from "./accounts"
import { useChannelContents, useSavedUrl } from "./channels"
import { useLatestLists, useMessages } from "./messages"

const QUESTION_MS = 60_000
/** Whoever waits for a file keeps asking, you are asked only once */
const REMEMBER_MS = 60 * 60_000
/** What nobody online had is looked for again */
const KEEP_AGAIN_MS = 10 * 60_000
const SEARCH_TIMEOUT_MS = 60_000

const answers = new Map<string /* device and file */, Promise<boolean>>()

function askToGive(
  who: string,
  { title = "a file", size }: FileRequest
): Promise<boolean> {
  return new Promise((resolve) => {
    toast(`${who} asks for ${title}`, {
      description: `${formatSize(size)} would go from this device. The server does not have it.`,
      duration: QUESTION_MS,
      action: { label: "Send", onClick: () => resolve(true) },
      onDismiss: () => resolve(false),
      onAutoClose: () => resolve(false),
    })
  })
}

// MARK: useGiveFiles

/** Gives large files to others who ask for them, while the app is open */
export function useGiveFiles() {
  const { service, workspace, account } = useAppContext()
  const { largeFiles } = service
  // With the one for what you save, your other devices ask there
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const channels = useDocHandles<ZernoChannel>(channelUrls, { suspense: false })
  const contents = useChannelContents(channelUrls)
  const savedUrl = useSavedUrl()
  const owners = useDeviceOwners()
  const nameOf = useNames()

  const decideRef = useRef<Decide>(async () => false)
  useEffect(() => {
    decideRef.current = async (request) => {
      const owner = owners.get(request.device)
      if (owner === account) return true
      if (!owner || settings.giveFiles === "never") return false
      if (settings.giveFiles === "always") return true
      if (request.isQuiet) return false

      const id = `${request.device} ${request.title} ${request.size}`
      let answer = answers.get(id)
      if (!answer) {
        answer = askToGive(nameOf(owner), request)
        answers.set(id, answer)
        setTimeout(() => answers.delete(id), REMEMBER_MS)
      }
      return await answer
    }
  }, [owners, account, nameOf])

  useEffect(() => {
    const channel = savedUrl && channels.get(savedUrl)
    largeFiles.setOwn(channel ? { channel, account } : undefined)
  }, [largeFiles, channels, savedUrl, account])

  useEffect(() => {
    const stops: (() => void)[] = []
    for (const channel of channels.values()) {
      if (!channel) continue
      stops.push(largeFiles.give(channel, (r) => decideRef.current(r)))
    }
    return () => {
      for (const stop of stops) stop()
    }
  }, [largeFiles, channels])

  useEffect(() => {
    for (const [channelUrl, { wanted }] of contents) {
      const channel = channels.get(channelUrl)
      if (!channel) continue
      largeFiles
        .returnWanted(channel, wanted, (r) => decideRef.current(r))
        .catch(console.error)
    }
  }, [largeFiles, channels, contents])
}

// MARK: useKeepFiles

export function limitInBytes(limit: LargeFilesLimit): number {
  return limit === 0 ? Infinity : limit * 1024 ** 3
}

export function useLargeFilesLimit() {
  const { largeFiles } = useAppContext().service
  const limit = useSyncExternalStore(
    onSettingsChange,
    () => settings.largeFilesLimit
  )
  useEffect(() => largeFiles.setLimit(limitInBytes(limit)), [largeFiles, limit])
}

const SAVE_SPACE_EVERY_MS = 6 * 60 * 60_000
/** Not while the app starts */
const SAVE_SPACE_AFTER_MS = 30_000

/** Not on a device that keeps all files, it would load them again */
export function useSaveSpace() {
  const { largeFiles } = useAppContext().service
  const isOn = useSyncExternalStore(
    onSettingsChange,
    () => settings.savesSpace && !settings.keepsFiles
  )
  useEffect(() => {
    largeFiles.setSavesSpace(isOn)
    if (!isOn) return
    const run = () => {
      largeFiles.saveSpace().catch(console.error)
    }
    const first = setTimeout(run, SAVE_SPACE_AFTER_MS)
    const timer = setInterval(run, SAVE_SPACE_EVERY_MS)
    return () => {
      clearTimeout(first)
      clearInterval(timer)
    }
  }, [largeFiles, isOn])
}

export function useKeepsFiles(): boolean {
  return useSyncExternalStore(onSettingsChange, () => settings.keepsFiles)
}

/** Loads every large file of the channel, the newest first */
export function useKeepFiles(channelUrl: AutomergeUrl) {
  const { service, account } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })
  const accounts = useChannelAccounts()
  const messages = useMessages(useLatestLists(channelUrl))
  // Not on every message
  const newest = useMemo(() => {
    const ids: string[] = []
    for (const { files = [] } of messages) {
      for (const file of files) if (isLarge(file)) ids.push(file.id)
    }
    return ids.join()
  }, [messages])

  useEffect(() => {
    if (!channel) return
    const stop = new AbortController()
    const run = async () => {
      const files: { file: ZernoLargeFile; createdAt: number }[] = []
      const signal = AbortSignal.any([
        stop.signal,
        AbortSignal.timeout(SEARCH_TIMEOUT_MS),
      ])
      for await (const { found } of service.messages.search({
        channels: [channel],
        accounts,
        matches: ({ files = [] }) => files.some(isLarge),
        signal,
      })) {
        for (const { message } of found) {
          const { createdAt, files: all = [] } = message
          for (const file of all) {
            if (isLarge(file)) files.push({ file, createdAt })
          }
        }
      }
      files.sort((a, b) => b.createdAt - a.createdAt)
      await service.largeFiles.keepAll(files, { channel, account }, stop.signal)
    }
    const start = () => {
      run().catch((e) => {
        if (!stop.signal.aborted) console.warn("Could not keep the files", e)
      })
    }
    start()
    const timer = setInterval(start, KEEP_AGAIN_MS)
    return () => {
      clearInterval(timer)
      stop.abort()
    }
  }, [service, account, accounts, channel, newest])
}
