import type { ZernoUnsentVideo } from "@/service"
import { prepareFile } from "./prepare-file"

const POSTER_SIDE = 640
// The very first frame is often black
const POSTER_AT = 1 /* s */
const OPEN_TIMEOUT_MS = 10_000
const FRAME_TIMEOUT_MS = 4000

/** A frame of the video and its length, `undefined` if this browser cannot play it */
export async function prepareVideo(
  file: File
): Promise<ZernoUnsentVideo | undefined> {
  const video = document.createElement("video")
  video.muted = true
  video.playsInline = true
  video.preload = "auto"
  const url = URL.createObjectURL(file)
  try {
    video.src = url
    await once(video, "loadedmetadata", OPEN_TIMEOUT_MS)
    if (video.videoWidth === 0) return undefined
    try {
      await seekToPoster(video)
    } catch (e) {
      // It still plays, so its poster is black
      console.warn("No frame of the video", e)
    }
    const bitmap = await frameOf(video)
    const poster = await prepareFile({
      bitmap,
      name: "Poster",
      type: "image/jpeg",
    })
    // What a browser records says `Infinity`
    const seconds = Number.isFinite(video.duration) ? video.duration : 0
    return { seconds, poster }
  } catch (e) {
    console.warn("No preview of the video", e)
    return undefined
  } finally {
    video.pause()
    video.removeAttribute("src")
    video.load()
    URL.revokeObjectURL(url)
  }
}

async function seekToPoster(video: HTMLVideoElement) {
  const seeked = once(video, "seeked", FRAME_TIMEOUT_MS)
  // Some phones load no frames until it plays, and may not let it play
  video.play().catch(() => {})
  video.currentTime = Math.min(POSTER_AT, video.duration / 2)
  await seeked
}

/** Black where the video has no frame yet */
async function frameOf(video: HTMLVideoElement): Promise<ImageBitmap> {
  const { videoWidth, videoHeight } = video
  const scale = Math.min(1, POSTER_SIDE / Math.max(videoWidth, videoHeight))
  const canvas = document.createElement("canvas")
  canvas.width = Math.max(1, Math.round(videoWidth * scale))
  canvas.height = Math.max(1, Math.round(videoHeight * scale))
  const context = canvas.getContext("2d")!
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  return await createImageBitmap(canvas)
}

/** Some phones never say that they cannot play it */
function once(
  video: HTMLVideoElement,
  event: string,
  timeout: number
): Promise<void> {
  return new Promise((resolve, reject) => {
    const signal = AbortSignal.timeout(timeout)
    signal.addEventListener("abort", () => reject(signal.reason))
    video.addEventListener(event, () => resolve(), { once: true })
    video.addEventListener("error", () => reject(video.error), { once: true })
  })
}
