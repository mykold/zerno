import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import { useDocSelector, useDocument, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import {
  compressVideo,
  isTooLong,
  isVideoFile,
  type CompressedVideo,
  type CompressOptions,
} from "@/lib/compress-video"
import { downloadFile } from "@/lib/file-url"
import type { FileMetadata, UnsentFile } from "@/lib/metadata"
import { prepareWithMetadata } from "@/lib/prepare-file"
import { prepareVideo } from "@/lib/prepare-video"
import { readMetadata } from "@/lib/read-metadata"
import {
  fileChunks,
  isLarge,
  MAX_FILE_SIZE,
  MAX_FILES_PER_MESSAGE,
  unsentSize,
  type FileSource,
  type LargeFileState,
  type ZernoChannel,
  type ZernoFile,
  type ZernoFileList,
  type ZernoUnsentFile,
} from "@/service"
import { onSettingsChange, settings } from "@/settings"
import { formatSize } from "@/utilities"
import { changeOf, rememberChange } from "./pictures"

// MARK: useFile

export type FileState =
  | { status: "waiting" } // Not on this device, larger than the limit or large
  | { status: "loading" }
  | { status: "loaded"; chunks: Uint8Array[] }

/**
 * Loads `file` if it is within the limit or on this device already, so what
 * was seen once stays there offline. The rest waits for `request`.
 */
export function useFile(file: ZernoFile): [FileState, request: () => void] {
  const { files } = useAppContext().service
  const limit = useLoadLimit()
  const isRequested = useSyncExternalStore(
    (onChange) => files.onRequest(onChange),
    () => files.isRequested(file)
  )
  const request = () => files.request(file)

  useEffect(() => {
    if (isLarge(file) || files.isRequested(file)) return
    if (file.size <= limit) {
      files.request(file)
      return
    }
    files.isOnDevice(file).then((isOnDevice) => {
      if (isOnDevice) files.request(file)
    })
  }, [files, file, limit])

  const [list] = useDocument<ZernoFileList>(
    isRequested ? file.list : undefined,
    { suspense: false }
  )
  if (!isRequested || isLarge(file)) return [{ status: "waiting" }, request]
  const chunks = list && fileChunks(list, file)
  if (!chunks) return [{ status: "loading" }, request]
  return [{ status: "loaded", chunks }, request]
}

/** The size up to which files load without a tap, in bytes */
function useLoadLimit(): number {
  const limit = useSyncExternalStore(onSettingsChange, () => settings.loadLimit)
  return limit * 1024 * 1024
}

// MARK: useLargeFile

/** Where the shown files are, others there are asked for what the server lacks */
export const FilesChannelContext = createContext<
  DocHandle<ZernoChannel> | undefined
>(undefined)

/** `undefined` for a file that is not large, {@link useFile} has that one */
export function useLargeFile(file: ZernoFile): LargeFileState | undefined {
  const { largeFiles } = useAppContext().service
  const state = useSyncExternalStore(
    (onChange) => largeFiles.onChange(onChange),
    () => (isLarge(file) ? largeFiles.state(file) : undefined)
  )
  const isWaiting = state?.status === "waiting"
  useEffect(() => {
    if (!isWaiting || !isLarge(file)) return
    largeFiles.check(file).catch(console.error)
  }, [largeFiles, file, isWaiting])
  return state
}

/** `undefined` where nobody can be asked */
export function useFileSource(): FileSource | undefined {
  const { account } = useAppContext()
  const channel = useContext(FilesChannelContext)
  return useMemo(() => channel && { channel, account }, [channel, account])
}

/** Resolves with the chunks of the file, once they are on this device */
export function useLoadFile() {
  const { service } = useAppContext()
  const source = useFileSource()
  return useCallback(
    async (file: ZernoFile): Promise<(Uint8Array | Blob)[]> => {
      if (!isLarge(file)) return await service.files.load(file)
      await service.largeFiles.load(file, source)
      return [await service.largeFiles.open(file)]
    },
    [service, source]
  )
}

// MARK: useFileMetadata

export type MetadataState =
  | { status: "waiting" | "loading" }
  | { status: "loaded"; metadata: FileMetadata | undefined }

/** Where and when it was taken, once the file is on this device */
export function useFileMetadata(
  file: ZernoFile
): [MetadataState, request: () => void] {
  const load = useLoadFile()
  const [{ status: smallStatus }, requestSmall] = useFile(file)
  // It takes a while to open a large one, so only for who asks
  const [askedId, setAskedId] = useState<string>()
  const isAsked = askedId === file.id
  const status = isLarge(file) && isAsked ? "loaded" : smallStatus
  const request = () => {
    if (isLarge(file)) setAskedId(file.id)
    else requestSmall()
  }
  const [read, setRead] = useState<{ id: string; metadata?: FileMetadata }>()

  useEffect(() => {
    if (status !== "loaded") return
    let isGone = false
    load(file)
      .then((chunks) => readMetadata(file, chunks))
      .catch((e) => {
        console.warn(`Could not read what ${file.name} says`, e)
        return undefined
      })
      .then((metadata) => {
        if (!isGone) setRead({ id: file.id, metadata })
      })
    return () => {
      isGone = true
    }
  }, [load, file, status])

  if (status === "waiting") return [{ status }, request]
  if (read?.id !== file.id) return [{ status: "loading" }, request]
  return [{ status: "loaded", metadata: read.metadata }, request]
}

// MARK: useIsMetadataKept

/** Whether what you send says where it was taken, unless you choose for a file */
export function useIsMetadataKept(): boolean {
  const { workspace } = useAppContext()
  return useDocSelector(workspace, (d) => d.privacy.metadata ?? false)
}

// MARK: useDownloadFile

export function useDownloadFile() {
  const load = useLoadFile()
  return useCallback(
    async (file: ZernoFile) => {
      try {
        downloadFile(file.name, await load(file))
      } catch (e) {
        if ((e as Error).name === "AbortError") return
        toast.error(`Could not download ${file.name}`, {
          description: (e as Error).message,
        })
      }
    },
    [load]
  )
}

/** `undefined` when it cannot be sent, which is told */
export async function prepareOrTell(
  original: File,
  maxSize = MAX_FILE_SIZE
): Promise<UnsentFile | undefined> {
  try {
    if (isVideoFile(original) && original.size <= maxSize) {
      return await prepareCompressed(await compressVideo(original), maxSize)
    }
    return await prepareAny(original, maxSize)
  } catch (e) {
    tellNotAdded(original, e as Error)
    return undefined
  }
}

async function prepareCompressed(
  { video, metadata }: CompressedVideo,
  maxSize: number
): Promise<UnsentFile | undefined> {
  const file = await prepareAny(video, maxSize)
  if (file && metadata) {
    const { video: bytes, ...about } = metadata
    file.metadata = { ...about, bytes }
  }
  return file
}

async function prepareAny(
  picked: File,
  maxSize: number
): Promise<UnsentFile | undefined> {
  // Only pictures get smaller, the rest need not be read
  if (picked.type.startsWith("image/") || picked.size <= MAX_FILE_SIZE) {
    const file = await prepareWithMetadata(picked)
    if (unsentSize(file) <= maxSize) return withoutLargePhoto(file)
  } else if (picked.size <= maxSize) {
    return {
      id: crypto.randomUUID(),
      name: picked.name,
      type: picked.type || "application/octet-stream",
      bytes: picked,
    }
  }
  tellTooLarge(picked, maxSize)
  return undefined
}

/** Only a small one is shown in the chat, the others are downloads */
function withoutLargePhoto(file: UnsentFile): UnsentFile {
  if (unsentSize(file) <= MAX_FILE_SIZE) return file
  return { ...file, photo: undefined }
}

function tellNotAdded({ name }: File, { message }: Error) {
  toast.error(`Could not add ${name}`, { description: message })
}

function tellTooLarge({ name }: File, maxSize: number, description?: string) {
  toast.error(`${name} is larger than ${formatSize(maxSize)}`, {
    description,
  })
}

interface SizeLimits {
  /** What others can load while this device is away */
  toLeave: number
  max: number
}

async function compressToFit(
  original: File,
  { toLeave, max }: SizeLimits,
  options: CompressOptions
): Promise<CompressedVideo> {
  try {
    return await compressVideo(original, { ...options, maxSize: toLeave })
  } catch (e) {
    if (!isTooLong(e) || max <= toLeave) throw e
    return await compressVideo(original, { ...options, maxSize: max })
  }
}

/** The same for a video, which is made smaller too */
async function prepareVideoOrTell(
  original: File,
  limits: SizeLimits,
  signal: AbortSignal,
  onChange: (change: Partial<PreparingFile>) => void
): Promise<UnsentFile | undefined> {
  const video = await prepareVideo(original)
  onChange({ poster: video?.poster })
  try {
    const compressed = await compressToFit(original, limits, {
      signal,
      onPercent: (percent) => onChange({ percent }),
    })
    const file = await prepareCompressed(compressed, limits.max)
    // Some browsers play only the copy
    if (file) file.video = video ?? (await prepareVideo(compressed.video))
    return file
  } catch (e) {
    if (signal.aborted) return undefined
    if (original.size > limits.max) {
      tellTooLarge(original, limits.max, (e as Error).message)
    } else tellNotAdded(original, e as Error)
    return undefined
  }
}

// MARK: useUnsentFiles

/** A picked file that is still being shrunk */
export interface PreparingFile {
  id: string
  name: string
  /** Only of a video */
  poster?: ZernoUnsentFile
  /** Missing where nobody knows how long it takes */
  percent?: number
  cancel: () => void
}

interface Unsent {
  files: UnsentFile[]
  preparing: PreparingFile[]
}

const NOTHING: Unsent = { files: [], preparing: [] }

// Survives a visit to another channel, on this device only
const unsent = new Map<AutomergeUrl /* channel */, Unsent>()
const unsentListeners = new Set<() => void>()

function onUnsentChange(listener: () => void) {
  unsentListeners.add(listener)
  return () => {
    unsentListeners.delete(listener)
  }
}

export function useUnsentFiles(channel: DocHandle<ZernoChannel>) {
  const channelUrl = channel.url
  const { service } = useAppContext()
  const read = () => unsent.get(channelUrl) ?? NOTHING
  const { files, preparing } = useSyncExternalStore(onUnsentChange, read)

  const set = (change: Partial<Unsent>) => {
    unsent.set(channelUrl, { ...read(), ...change })
    for (const listener of unsentListeners) listener()
  }
  const update = (change: (files: UnsentFile[]) => UnsentFile[]) =>
    set({ files: change(read().files) })

  const changePreparing = (id: string, change: Partial<PreparingFile>) =>
    set({
      preparing: read().preparing.map((file) =>
        file.id === id ? { ...file, ...change } : file
      ),
    })
  const removePreparing = (id: string) =>
    set({ preparing: read().preparing.filter((file) => file.id !== id) })

  const add = async (picked: File[]) => {
    const { files, preparing } = read()
    const room = MAX_FILES_PER_MESSAGE - files.length - preparing.length
    if (picked.length > room) {
      toast.error(`A message holds up to ${MAX_FILES_PER_MESSAGE} files`)
    }

    const accepted = picked.slice(0, Math.max(room, 0)).map((original) => {
      const id = crypto.randomUUID()
      const controller = new AbortController()
      const cancel = () => {
        controller.abort()
        removePreparing(id)
      }
      return { id, original, cancel, signal: controller.signal }
    })
    const added = accepted.map(({ id, original, cancel }) => ({
      id,
      name: original.name,
      cancel,
    }))
    set({ preparing: [...preparing, ...added] })

    // The store is asked only when it matters
    const limits = { toLeave: MAX_FILE_SIZE, max: MAX_FILE_SIZE }
    if (picked.some((file) => file.size > MAX_FILE_SIZE)) {
      limits.max = await service.files.largest()
      if (picked.some(isVideoFile)) {
        limits.toLeave = await service.files.largestToLeave(channel)
      }
    }
    for (const { id, original, signal } of accepted) {
      if (signal.aborted) continue
      const file = isVideoFile(original)
        ? await prepareVideoOrTell(original, limits, signal, (change) =>
            changePreparing(id, change)
          )
        : await prepareOrTell(original, limits.max)
      if (signal.aborted) continue
      if (file) update((files) => [...files, file])
      removePreparing(id)
    }
  }

  return {
    files,
    preparing,
    add,
    /** `id` when the changed one has another */
    change: (changed: UnsentFile, id: string = changed.id) =>
      update((files) => files.map((file) => (file.id === id ? changed : file))),
    chooseMetadata: (file: UnsentFile, keepsMetadata: boolean) => {
      const chosen = { ...file, keepsMetadata }
      const change = changeOf(file)
      if (change) rememberChange(chosen, change)
      update((files) => files.map((f) => (f.id === file.id ? chosen : f)))
    },
    remove: (id: string) =>
      update((files) => files.filter((file) => file.id !== id)),
    clear: () => update(() => []),
    restore: (notSent: UnsentFile[]) =>
      update((files) => [...notSent, ...files]),
  }
}

// MARK: useDroppedFiles

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files")
const isDialogOpen = () => !!document.querySelector("[role=dialog]")

// The text of a note takes them itself
const isTaken = (e: Event) =>
  e.defaultPrevented || !!(e.target as Element).closest?.("[data-takes-files]")

/** Files dropped or pasted anywhere in the window */
export function useDroppedFiles(onFiles: (files: File[]) => void) {
  const [isDragging, setIsDragging] = useState(false)
  const onFilesRef = useRef(onFiles)
  useEffect(() => {
    onFilesRef.current = onFiles
  })

  useEffect(() => {
    // Entering a child fires before leaving its parent
    let depth = 0
    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e) || isDialogOpen()) return
      depth++
      setIsDragging(true)
    }
    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e) || depth === 0) return
      depth--
      if (depth === 0) setIsDragging(false)
    }
    // Without it the browser leaves the app and opens the file
    const onDragOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      const isMine = !isTaken(e) && !isDialogOpen()
      e.preventDefault()
      depth = 0
      setIsDragging(false)
      if (isMine) onFilesRef.current([...e.dataTransfer!.files])
    }
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length === 0 || isTaken(e) || isDialogOpen()) return
      // Text copied from an office app comes with a picture of itself
      if (e.clipboardData!.getData("text/plain")) return
      e.preventDefault()
      onFilesRef.current(files)
    }
    window.addEventListener("dragenter", onDragEnter)
    window.addEventListener("dragleave", onDragLeave)
    window.addEventListener("dragover", onDragOver)
    // Before the editor of the message, which would take them as text
    window.addEventListener("drop", onDrop, true)
    window.addEventListener("paste", onPaste, true)
    return () => {
      window.removeEventListener("dragenter", onDragEnter)
      window.removeEventListener("dragleave", onDragLeave)
      window.removeEventListener("dragover", onDragOver)
      window.removeEventListener("drop", onDrop, true)
      window.removeEventListener("paste", onPaste, true)
    }
  }, [])

  return isDragging
}
