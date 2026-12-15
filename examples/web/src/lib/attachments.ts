import type { ZernoAttachment, ZernoMessage } from "@/service"
import { IMAGE_TYPES } from "@/lib/prepare-file"

// `type` comes from the sender, so it is checked against what we show
export type ImageAttachment = ZernoAttachment &
  Required<Pick<ZernoAttachment, "image">>

export function isImage(
  attachment: ZernoAttachment
): attachment is ImageAttachment {
  return !!attachment.image && IMAGE_TYPES.includes(attachment.type)
}

/** The message as one line of text, also when it has only files */
export function messageText(message: ZernoMessage): string {
  if (message.content.val) return message.content.val
  const attachments = message.attachments ?? []
  if (attachments.length === 0) return ""
  if (attachments.every(isImage)) {
    return attachments.length === 1 ? "Photo" : `${attachments.length} photos`
  }
  return attachments.length === 1
    ? attachments[0].name
    : `${attachments.length} files`
}

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

const urls = new Map<string, string>()

// Kept while the app is open: a photo scrolled back to shows at once
export function objectUrl(
  id: string,
  chunks: Uint8Array[],
  type: string
): string {
  let url = urls.get(id)
  if (!url) {
    url = URL.createObjectURL(
      new Blob(
        chunks.map((chunk) => chunk.slice()),
        { type }
      )
    )
    urls.set(id, url)
  }
  return url
}

export function saveAs(name: string, chunks: Uint8Array[]) {
  // Never the sender's type, which could be a page with scripts
  const url = URL.createObjectURL(
    new Blob(
      chunks.map((chunk) => chunk.slice()),
      { type: "application/octet-stream" }
    )
  )
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
