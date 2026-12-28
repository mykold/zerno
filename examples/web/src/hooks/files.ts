import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import { useDocSelector, useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import {
  compressVideo,
  isVideoFile,
  type CompressedVideo,
} from "@/lib/compress-video"
import { downloadFile } from "@/lib/file-url"
import type { FileMetadata, UnsentFile } from "@/lib/metadata"
import { prepareWithMetadata } from "@/lib/prepare-file"
import { prepareVideo } from "@/lib/prepare-video"
import { readMetadata } from "@/lib/read-metadata"
import {
  fileChunks,
  MAX_FILE_SIZE,
  MAX_FILES_PER_MESSAGE,
  type ZernoFile,
  type ZernoFileList,
  type ZernoUnsentFile,
} from "@/service"
import { onSettingsChange, settings } from "@/settings"
import { formatSize } from "@/utilities"
import { changeOf, rememberChange } from "./pictures"

// MARK: useFile

export type FileState =
  | { status: "waiting" } // Larger than the limit and not on this device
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
    if (files.isRequested(file)) return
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
  if (!isRequested) return [{ status: "waiting" }, request]
  const chunks = list && fileChunks(list, file)
  if (!chunks) return [{ status: "loading" }, request]
  return [{ status: "loaded", chunks }, request]
}

/** The size up to which files load without a tap, in bytes */
function useLoadLimit(): number {
  const limit = useSyncExternalStore(onSettingsChange, () => settings.loadLimit)
  return limit * 1024 * 1024
}

// MARK: useFileMetadata

export type MetadataState =
  | { status: "waiting" | "loading" }
  | { status: "loaded"; metadata: FileMetadata | undefined }

/** Where and when it was taken, once the file is on this device */
export function useFileMetadata(
  file: ZernoFile
): [MetadataState, request: () => void] {
  const { files } = useAppContext().service
  const [{ status }, request] = useFile(file)
  const [read, setRead] = useState<{ id: string; metadata?: FileMetadata }>()

  useEffect(() => {
    if (status !== "loaded") return
    let isGone = false
    files
      .load(file)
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
  }, [files, file, status])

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
  const { files } = useAppContext().service
  return useCallback(
    async (file: ZernoFile) => {
      try {
        downloadFile(file.name, await files.load(file))
      } catch (e) {
        toast.error(`Could not download ${file.name}`, {
          description: (e as Error).message,
        })
      }
    },
    [files]
  )
}

/** `undefined` when it cannot be sent, which is told */
export async function prepareOrTell(
  original: File
): Promise<UnsentFile | undefined> {
  try {
    if (isVideoFile(original) && original.size <= MAX_FILE_SIZE) {
      return await prepareCompressed(await compressVideo(original))
    }
    return await prepareSmall(original)
  } catch (e) {
    tellNotAdded(original, e as Error)
    return undefined
  }
}

async function prepareCompressed({
  video,
  metadata,
}: CompressedVideo): Promise<UnsentFile | undefined> {
  const file = await prepareSmall(video)
  if (file && metadata) {
    const { video: withMetadata, ...about } = metadata
    const bytes = new Uint8Array(await withMetadata.arrayBuffer())
    file.metadata = { ...about, bytes }
  }
  return file
}

async function prepareSmall(picked: File): Promise<UnsentFile | undefined> {
  // Only pictures get smaller, the rest need not be read
  if (picked.type.startsWith("image/") || picked.size <= MAX_FILE_SIZE) {
    const file = await prepareWithMetadata(picked)
    if (file.bytes.length <= MAX_FILE_SIZE) return file
  }
  tellTooLarge(picked)
  return undefined
}

function tellNotAdded({ name }: File, { message }: Error) {
  toast.error(`Could not add ${name}`, { description: message })
}

function tellTooLarge({ name }: File, description?: string) {
  toast.error(`${name} is larger than ${formatSize(MAX_FILE_SIZE)}`, {
    description,
  })
}

/** The same for a video, which is made smaller too */
async function prepareVideoOrTell(
  original: File,
  signal: AbortSignal,
  onChange: (change: Partial<PreparingFile>) => void
): Promise<UnsentFile | undefined> {
  const video = await prepareVideo(original)
  onChange({ poster: video?.poster })
  try {
    const compressed = await compressVideo(original, {
      maxSize: MAX_FILE_SIZE,
      signal,
      onPercent: (percent) => onChange({ percent }),
    })
    const file = await prepareCompressed(compressed)
    // Some browsers play only the copy
    if (file) file.video = video ?? (await prepareVideo(compressed.video))
    return file
  } catch (e) {
    if (signal.aborted) return undefined
    if (original.size > MAX_FILE_SIZE) {
      tellTooLarge(original, (e as Error).message)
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

export function useUnsentFiles(channelUrl: AutomergeUrl) {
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

    for (const { id, original, signal } of accepted) {
      if (signal.aborted) continue
      const file = isVideoFile(original)
        ? await prepareVideoOrTell(original, signal, (change) =>
            changePreparing(id, change)
          )
        : await prepareOrTell(original)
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
