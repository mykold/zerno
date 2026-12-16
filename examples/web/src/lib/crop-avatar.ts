import type { ZernoAvatar } from "@/service"

const AVATAR_SIDE = 256

/** A square part of a photo, in its pixels */
export interface Crop {
  x: number /* center */
  y: number /* center */
  side: number
}

export async function cropAvatar(
  image: HTMLImageElement,
  { x, y, side }: Crop
): Promise<ZernoAvatar> {
  const canvas = new OffscreenCanvas(AVATAR_SIDE, AVATAR_SIDE)
  const context = canvas.getContext("2d")!
  context.imageSmoothingQuality = "high"
  context.drawImage(
    image,
    x - side / 2,
    y - side / 2,
    side,
    side,
    0,
    0,
    AVATAR_SIDE,
    AVATAR_SIDE
  )

  let blob = await canvas.convertToBlob({ type: "image/webp", quality: 0.8 })
  if (blob.type !== "image/webp") {
    // Safari cannot write WebP, and JPEG turns what is transparent black
    context.globalCompositeOperation = "destination-over"
    context.fillStyle = "white"
    context.fillRect(0, 0, AVATAR_SIDE, AVATAR_SIDE)
    blob = await canvas.convertToBlob({ type: "image/jpeg", quality: 0.8 })
  }
  return {
    id: crypto.randomUUID(),
    type: blob.type,
    bytes: new Uint8Array(await blob.arrayBuffer()),
  }
}
