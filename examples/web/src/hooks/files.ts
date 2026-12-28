import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"
import { useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { downloadFile } from "@/lib/file-url"
import { prepareFile } from "@/lib/prepare-file"
import { prepareVideo } from "@/lib/prepare-video"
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
): Promise<ZernoUnsentFile | undefined> {
  try {
    const file = await prepareFile(original)
    if (file.bytes.length <= MAX_FILE_SIZE) return file
    toast.error(`${original.name} is larger than ${formatSize(MAX_FILE_SIZE)}`)
  } catch (e) {
    toast.error(`Could not add ${original.name}`, {
      description: (e as Error).message,
    })
  }
  return undefined
}

// MARK: useUnsentFiles

// Survives a visit to another channel, on this device only
const unsent = new Map<AutomergeUrl /* channel */, ZernoUnsentFile[]>()

export function useUnsentFiles(channelUrl: AutomergeUrl) {
  const [files, setFiles] = useState(() => unsent.get(channelUrl) ?? [])
  const [preparingCount, setPreparingCount] = useState(0)

  const update = (change: (files: ZernoUnsentFile[]) => ZernoUnsentFile[]) => {
    const next = change(unsent.get(channelUrl) ?? [])
    unsent.set(channelUrl, next)
    setFiles(next)
  }

  const add = async (picked: File[]) => {
    const room = MAX_FILES_PER_MESSAGE - files.length - preparingCount
    if (picked.length > room) {
      toast.error(`A message holds up to ${MAX_FILES_PER_MESSAGE} files`)
    }
    const accepted = picked.slice(0, Math.max(room, 0))
    setPreparingCount((count) => count + accepted.length)
    for (const original of accepted) {
      const file = await prepareOrTell(original)
      if (file && original.type.startsWith("video/")) {
        file.video = await prepareVideo(original)
      }
      if (file) update((files) => [...files, file])
      setPreparingCount((count) => count - 1)
    }
  }

  return {
    files,
    preparingCount,
    add,
    /** `id` when the changed one has another */
    change: (changed: ZernoUnsentFile, id: string = changed.id) =>
      update((files) => files.map((file) => (file.id === id ? changed : file))),
    remove: (id: string) =>
      update((files) => files.filter((file) => file.id !== id)),
    clear: () => update(() => []),
    restore: (notSent: ZernoUnsentFile[]) =>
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
