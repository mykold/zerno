import type { ZernoPhoto, ZernoUnsentFile } from "@/service"
import { erasePlace } from "./erase-place"
import type { DrawnPicture, Prepared, PrepareRequest } from "./prepare-file"

const MAX_SIDE = 2048
const PREVIEW_SIDE = 24
const STICKER_SIDE = 512
// Safari cannot write WebP, and a photo as a PNG is ten times larger
const SMALL_STICKER_SIDE = 320
const MAX_STICKER_SIZE = 150 * 1024

/** Not every system knows the type of these */
const PHOTO_NAME = /\.(heic|heif|avif|dng|tiff?)$/i

async function draw(bitmap: ImageBitmap, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const canvas = new OffscreenCanvas(
    Math.max(1, Math.round(bitmap.width * scale)),
    Math.max(1, Math.round(bitmap.height * scale))
  )
  const context = canvas.getContext("2d")!
  context.imageSmoothingQuality = "high"
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const { width, height } = canvas
  const blob = await canvas.convertToBlob({ type: "image/webp", quality })
  return { canvas, blob, width, height }
}

async function bytesOf(blob: Blob) {
  return new Uint8Array(await blob.arrayBuffer())
}

/**
 * Shrinks a photo and drops its metadata, such as where it was taken. One that
 * this browser cannot decode loses only the place. Other files go as they are.
 */
async function prepareFile(file: File): Promise<ZernoUnsentFile> {
  const original = {
    id: crypto.randomUUID(),
    name: file.name,
    type: file.type || "application/octet-stream",
    bytes: await bytesOf(file),
  }
  const isPhoto = file.type.startsWith("image/") || PHOTO_NAME.test(file.name)
  if (!isPhoto || file.type === "image/svg+xml") return original

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    erasePlace(original.bytes)
    return original
  }

  // Drawing it would keep only the first frame
  if (file.type === "image/gif") {
    const photo = await photoOf(bitmap)
    bitmap.close()
    return { ...original, photo }
  }
  return await shrinkPhoto({ bitmap, name: file.name, type: file.type })
}

async function photoOf(bitmap: ImageBitmap): Promise<ZernoPhoto> {
  const preview = await draw(bitmap, PREVIEW_SIDE, 0.5)
  return {
    width: bitmap.width,
    height: bitmap.height,
    preview: await bytesOf(preview.blob),
  }
}

async function shrinkPhoto(picture: DrawnPicture): Promise<ZernoUnsentFile> {
  const { bitmap, name, type } = picture
  try {
    const photo = await photoOf(bitmap)
    const drawn = await draw(bitmap, MAX_SIDE, 0.85)
    let { blob } = drawn
    // Safari cannot write WebP and gives a PNG, far too big for a photo
    if (blob.type !== "image/webp" && type !== "image/png") {
      blob = await drawn.canvas.convertToBlob({
        type: "image/jpeg",
        quality: 0.85,
      })
    }
    return {
      id: crypto.randomUUID(),
      name: name.replace(/\.\w+$/, "") + "." + blob.type.slice(6),
      type: blob.type,
      bytes: await bytesOf(blob),
      photo: { ...photo, width: drawn.width, height: drawn.height },
    }
  } finally {
    bitmap.close()
  }
}

/** The edges stay transparent */
async function prepareSticker({
  bitmap,
}: DrawnPicture): Promise<ZernoUnsentFile> {
  try {
    let drawn = await draw(bitmap, STICKER_SIDE, 0.85)
    if (drawn.blob.size > MAX_STICKER_SIZE) {
      drawn = await draw(bitmap, SMALL_STICKER_SIDE, 0.85)
    }
    const { blob, width, height } = drawn
    return {
      id: crypto.randomUUID(),
      name: "Sticker." + blob.type.slice(6),
      type: blob.type,
      bytes: await bytesOf(blob),
      // It would be in every message, and show through what is transparent
      photo: { width, height, preview: new Uint8Array() },
    }
  } finally {
    bitmap.close()
  }
}

function prepare({ original, isSticker }: PrepareRequest) {
  if (original instanceof File) return prepareFile(original)
  if (isSticker) return prepareSticker(original)
  return shrinkPhoto(original)
}

self.onmessage = async ({ data }: MessageEvent<PrepareRequest>) => {
  const answer: Prepared = await prepare(data).then(
    (file) => ({ file }),
    (error: Error) => ({ error })
  )
  self.postMessage(answer)
}
