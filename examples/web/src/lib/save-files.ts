import type { DocHandle } from "zerno-react"
import { toast } from "sonner"

import { showUploadToast } from "@/components/app-toast"
import type { EventDraft } from "@/components/events/event-dialog"
import {
  isLarge,
  MAX_FILE_SIZE,
  unsentSize,
  type EventDetails,
  type Service,
  type ZernoChannel,
  type ZernoFile,
  type ZernoForwardedFile,
  type ZernoUnsentFile,
} from "@/service"

const warnBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()

/**
 * Stores the files one by one, with their progress in a toast. Large ones can
 * be cancelled there, which throws an `AbortError`
 */
export async function saveFiles(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  author: string /* Account id */,
  files: (ZernoUnsentFile | ZernoForwardedFile)[]
): Promise<ZernoFile[]> {
  if (files.length === 0) return []
  const label = files.length === 1 ? files[0].name : `${files.length} files`
  let total = 0
  for (const file of files) total += unsentSize(file)
  const controller = new AbortController()
  const hasLarge = files.some((file) => unsentSize(file) > MAX_FILE_SIZE)

  let sent = 0
  const toastId = crypto.randomUUID()
  let isShown = false
  const showProgress = () => {
    isShown = true
    showUploadToast({
      id: toastId,
      title: `Sending ${label}`,
      part: total === 0 ? 1 : sent / total,
      onCancel: hasLarge ? () => controller.abort() : undefined,
    })
  }
  // A photo on a good connection is there before anyone reads a toast
  const timer = setTimeout(showProgress, 700)
  window.addEventListener("beforeunload", warnBeforeUnload)

  try {
    const saved: ZernoFile[] = []
    for (const file of files) {
      controller.signal.throwIfAborted()
      const onProgress = (bytes: number) => {
        sent += bytes
        if (isShown) showProgress()
      }
      const args = { channel, author, onProgress }
      if (file.sticker && "bytes" in file) {
        saved.push(await service.stickers.save({ ...args, file }))
        continue
      }
      const { signal } = controller
      saved.push(await service.files.save({ ...args, file, signal }))
    }
    // The message does not wait for it
    tellIfOnlyHere(service, channel, saved).catch(console.error)
    return saved
  } finally {
    clearTimeout(timer)
    toast.dismiss(toastId)
    window.removeEventListener("beforeunload", warnBeforeUnload)
  }
}

/** Others cannot load it once this device is away */
async function tellIfOnlyHere(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  files: ZernoFile[]
) {
  const onlyHere: ZernoFile[] = []
  for (const file of files) {
    if (!isLarge(file)) continue
    const isStored = await service.largeFiles
      .isInStore(file, channel)
      .catch(() => false)
    if (!isStored) onlyHere.push(file)
  }
  if (onlyHere.length === 0) return
  const isOne = onlyHere.length === 1
  const them = isOne ? "it" : "them"
  toast("Keep Zerno open on this device", {
    description: `The server did not take ${isOne ? onlyHere[0].name : `${onlyHere.length} files`}, so others get ${them} from here while you are online.`,
    duration: 10_000,
  })
}

/** Stores the photo of an event, when it is a new one */
export async function savePhoto(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  author: string /* Account id */,
  { photo, ...details }: EventDraft
): Promise<EventDetails> {
  if (!photo || !("bytes" in photo)) return { ...details, photo }
  const [saved] = await saveFiles(service, channel, author, [photo])
  return { ...details, photo: saved }
}
