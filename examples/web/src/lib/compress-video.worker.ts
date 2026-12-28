import {
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  Conversion,
  Input,
  MATROSKA,
  MkvOutputFormat,
  MovOutputFormat,
  MP4,
  Mp4OutputFormat,
  Output,
  QTFF,
  Quality,
  WEBM,
  WebMOutputFormat,
} from "mediabunny"
import type {
  ConversionAudioOptions,
  ConversionVideoOptions,
  InputVideoTrack,
  OutputFormat,
} from "mediabunny"

import type { CompressAnswer, CompressRequest } from "./compress-video"

/** The best first, `side` is the shorter one */
const VIDEO_STEPS = [
  { side: 720, bitrate: 2_000_000 },
  { side: 480, bitrate: 1_000_000 },
]
const AUDIO_BITRATE = 128_000
const MAX_FRAME_RATE = 30
/** Below this much over what we aim at, compressing again only loses quality */
const TOLERANCE = 1.25
/** Encoders do not hit the bitrate exactly */
const RESERVE = 1.05
const STATS_PACKETS = 200

type Compressed = { video: File } | { maxSeconds: number }

const tell = (answer: CompressAnswer) => self.postMessage(answer)

async function prepare({
  file,
  maxSize,
}: CompressRequest): Promise<Compressed> {
  const input = new Input({
    source: new BlobSource(file),
    formats: [MP4, QTFF, WEBM, MATROSKA],
  })
  const track = (await input.canRead()) && (await input.getPrimaryVideoTrack())
  // Not a video, whatever its name says
  if (!track) return { video: file }

  if (maxSize !== undefined) {
    try {
      const compressed = await compress({ file, maxSize, input, track })
      if (compressed) return compressed
    } catch (e) {
      console.warn("The video keeps its size", e)
    }
  }
  return { video: await dropMetadata(file, input) }
}

/** `undefined` where that does not make it better */
async function compress(args: {
  file: File
  maxSize: number
  input: Input
  track: InputVideoTrack
}): Promise<Compressed | undefined> {
  const { file, maxSize, input, track } = args
  if (!(await track.canDecode())) return undefined

  const width = await track.getDisplayWidth()
  const height = await track.getDisplayHeight()
  const side = Math.min(width, height)
  const seconds = await input.computeDuration()
  const stats = await track.computePacketStats(STATS_PACKETS)
  const audio = await prepareAudio(input)

  const [best] = VIDEO_STEPS
  const bitrate = (file.size * 8) / seconds
  const isSmall =
    side <= best.side && bitrate <= (best.bitrate + AUDIO_BITRATE) * TOLERANCE
  if (isSmall && file.size <= maxSize) return undefined

  const bits = (maxSize * 8) / RESERVE
  const steps = VIDEO_STEPS.filter(
    (step) => (step.bitrate + audio.bitrate) * seconds <= bits
  )
  for (const step of steps) {
    const video: ConversionVideoOptions = {
      codec: "avc",
      quality: new Quality({ bitrate: Math.min(step.bitrate, bitrate) }),
      forceTranscode: true,
    }
    if (side > step.side) {
      if (width < height) video.width = step.side
      else video.height = step.side
    }
    if (stats.averagePacketRate > MAX_FRAME_RATE * TOLERANCE) {
      video.frameRate = MAX_FRAME_RATE
    }

    const format = new Mp4OutputFormat()
    const bytes = await convert({ input, format, video, audio: audio.options })
    if (!bytes) return undefined
    if (bytes.byteLength > maxSize) continue
    if (bytes.byteLength >= file.size) return undefined
    const name = `${file.name.replace(/\.[^.]+$/, "")}.mp4`
    return { video: new File([bytes], name, { type: "video/mp4" }) }
  }

  if (file.size <= maxSize) return undefined
  const least = VIDEO_STEPS[VIDEO_STEPS.length - 1].bitrate + audio.bitrate
  return { maxSeconds: Math.floor(bits / least) }
}

/** The same picture and sound in a new file, which does not say where it was */
async function dropMetadata(file: File, input: Input): Promise<File> {
  const bytes = await convert({ input, format: await sameFormat(input) })
  if (!bytes) throw new Error("The place where it was filmed stays in it.")
  return new File([bytes], file.name, { type: file.type })
}

async function sameFormat(input: Input): Promise<OutputFormat> {
  const format = await input.getFormat()
  if (format === MP4) return new Mp4OutputFormat()
  if (format === QTFF) return new MovOutputFormat()
  if (format === WEBM) return new WebMOutputFormat()
  return new MkvOutputFormat()
}

/** `undefined` if the picture or the sound would be lost */
async function convert(args: {
  input: Input
  format: OutputFormat
  video?: ConversionVideoOptions
  audio?: ConversionAudioOptions
}): Promise<ArrayBuffer | undefined> {
  const { input, format, video, audio } = args
  const target = new BufferTarget()
  const conversion = await Conversion.init({
    input,
    output: new Output({ format, target }),
    tracks: "primary",
    video,
    audio,
    tags: {},
    showWarnings: false,
  })
  const picture = await input.getPrimaryVideoTrack()
  const sound = await input.getPrimaryAudioTrack()
  for (const track of [picture, sound]) {
    if (track && !conversion.utilizedTracks.includes(track)) return undefined
  }

  let percent = -1
  conversion.onProgress = (progress) => {
    const next = Math.floor(progress * 100)
    if (next === percent) return
    percent = next
    tell({ percent })
  }
  await conversion.execute()
  return target.buffer!
}

/** Sound that is small already, or cannot be written here, is copied */
async function prepareAudio(
  input: Input
): Promise<{ options: ConversionAudioOptions; bitrate: number }> {
  const track = await input.getPrimaryAudioTrack()
  if (!track) return { options: {}, bitrate: 0 }

  const { averageBitrate } = await track.computePacketStats(STATS_PACKETS)
  const isSmall =
    (await track.getCodec()) === "aac" &&
    averageBitrate <= AUDIO_BITRATE * TOLERANCE
  if (isSmall || !(await canEncodeAudio("aac"))) {
    return { options: {}, bitrate: averageBitrate }
  }
  const quality = new Quality({ bitrate: AUDIO_BITRATE })
  return { options: { codec: "aac", quality }, bitrate: AUDIO_BITRATE }
}

self.onmessage = async ({ data }: MessageEvent<CompressRequest>) => {
  try {
    tell(await prepare(data))
  } catch (e) {
    tell({ error: e as Error })
  }
}
