import type { DocHandle } from "zerno-react"
import { toast } from "sonner"

import type { EventDraft } from "@/components/events/event-dialog"
import type {
  EventDetails,
  Service,
  ZernoChannel,
  ZernoFile,
  ZernoUnsentFile,
} from "@/service"

const warnBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault()

/** Stores the files one by one, with their progress in a toast */
export async function saveFiles(
  service: Service,
  channel: DocHandle<ZernoChannel>,
  author: string /* Account id */,
  files: ZernoUnsentFile[]
): Promise<ZernoFile[]> {
  if (files.length === 0) return []
  const label = files.length === 1 ? files[0].name : `${files.length} files`
  let total = 0
  for (const file of files) total += file.bytes.length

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
    const saved: ZernoFile[] = []
    for (const file of files) {
      const store = file.sticker ? service.stickers : service.files
      const savedFile = await store.save({
        channel,
        author,
        file,
        onProgress: (bytes) => {
          sent += bytes
          if (isShown) showProgress()
        },
      })
      saved.push(savedFile)
    }
    return saved
  } finally {
    clearTimeout(timer)
    toast.dismiss(toastId)
    window.removeEventListener("beforeunload", warnBeforeUnload)
  }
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
