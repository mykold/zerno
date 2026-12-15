import { useEffect, useRef, useState } from "react"
import type { AutomergeUrl, DocHandle } from "@automerge/automerge-repo/slim"
import { toast } from "sonner"

import {
  MAX_ATTACHMENTS,
  MAX_FILE_SIZE,
  type Service,
  type ZernoAttachment,
  type ZernoChannel,
  type ZernoFile,
} from "@/service"
import { prepareFile } from "@/lib/prepare-file"

export interface PendingFile {
  id: string
  file: ZernoFile
}

// Files picked but not sent survive a visit to another channel, on this
// device only
const pending = new Map<AutomergeUrl, PendingFile[]>()

export function useAttachments(channelUrl: AutomergeUrl) {
  const [files, setFiles] = useState(() => pending.get(channelUrl) ?? [])
  const [preparing, setPreparing] = useState(0)

  const update = (change: (files: PendingFile[]) => PendingFile[]) => {
    const next = change(pending.get(channelUrl) ?? [])
    pending.set(channelUrl, next)
    setFiles(next)
  }

  const add = async (picked: File[]) => {
    const room = MAX_ATTACHMENTS - files.length - preparing
    if (picked.length > room) {
      toast.error(`A message holds up to ${MAX_ATTACHMENTS} files`)
    }
    const accepted = picked.slice(0, Math.max(room, 0))
    setPreparing((count) => count + accepted.length)
    for (const original of accepted) {
      try {
        const file = await prepareFile(original)
        if (file.bytes.length > MAX_FILE_SIZE) {
          toast.error(`${original.name} is larger than 10 MB`)
        } else {
          update((files) => [...files, { id: crypto.randomUUID(), file }])
        }
      } catch (e) {
        toast.error(`Could not add ${original.name}`, {
          description: (e as Error).message,
        })
      }
      setPreparing((count) => count - 1)
    }
  }

  return {
    files,
    preparing,
    add,
    remove: (id: string) =>
      update((files) => files.filter((file) => file.id !== id)),
    clear: () => update(() => []),
    restore: (sent: PendingFile[]) => update((files) => [...sent, ...files]),
  }
}

const warnBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()

/** Stores picked files one by one, with their progress in a toast */
export async function saveFiles(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  files: PendingFile[]
): Promise<ZernoAttachment[]> {
  if (files.length === 0) return []
  const label =
    files.length === 1 ? files[0].file.name : `${files.length} files`
  let total = 0
  for (const { file } of files) total += file.bytes.length

  let sent = 0
  const toastId = crypto.randomUUID()
  let isShown = false
  const showProgress = () => {
    isShown = true
    const percent = total === 0 ? 100 : Math.floor((sent / total) * 100)
    toast.loading(`Sending ${label}, ${percent}%`, { id: toastId })
  }
  // A photo on a good connection is there before anyone reads a toast
  const timer = setTimeout(showProgress, 700)
  window.addEventListener("beforeunload", warnBeforeUnload)

  try {
    const attachments: ZernoAttachment[] = []
    for (const { file } of files) {
      const attachment = await service.channels.files.save({
        channel,
        file,
        onProgress: (bytes) => {
          sent += bytes
          if (isShown) showProgress()
        },
      })
      attachments.push(attachment)
    }
    return attachments
  } finally {
    clearTimeout(timer)
    toast.dismiss(toastId)
    window.removeEventListener("beforeunload", warnBeforeUnload)
  }
}

const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes("Files")
const isDialogOpen = () => !!document.querySelector("[role=dialog]")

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
      e.preventDefault()
      depth = 0
      setIsDragging(false)
      if (!isDialogOpen()) onFilesRef.current([...e.dataTransfer!.files])
    }
    const onPaste = (e: ClipboardEvent) => {
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length === 0 || isDialogOpen()) return
      // Text copied from an office app comes with a picture of itself
      if (e.clipboardData!.getData("text/plain")) return
      e.preventDefault()
      onFilesRef.current(files)
    }
    window.addEventListener("dragenter", onDragEnter)
    window.addEventListener("dragleave", onDragLeave)
    window.addEventListener("dragover", onDragOver)
    window.addEventListener("drop", onDrop)
    window.addEventListener("paste", onPaste)
    return () => {
      window.removeEventListener("dragenter", onDragEnter)
      window.removeEventListener("dragleave", onDragLeave)
      window.removeEventListener("dragover", onDragOver)
      window.removeEventListener("drop", onDrop)
      window.removeEventListener("paste", onPaste)
    }
  }, [])

  return isDragging
}
