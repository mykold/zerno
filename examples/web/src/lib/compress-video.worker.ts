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
  StreamTarget,
  WEBM,
  WebMOutputFormat,
} from "mediabunny"
import type {
  ConversionAudioOptions,
  ConversionVideoOptions,
  InputVideoTrack,
  MetadataTags,
  OutputFormat,
  StreamTargetChunk,
  Target,
} from "mediabunny"

import type {
  CompressAnswer,
  CompressedVideo,
  CompressRequest,
  ReadAnswer,
  ReadRequest,
} from "./compress-video"
import type { FileMetadata } from "./metadata"
import { canKeepLargeFiles, TEMPORARY } from "./sealed-files/folders"

/** The best first, `side` is the shorter one */
const VIDEO_STEPS = [
  { side: 720, bitrate: 2_000_000 },
  { side: 480, bitrate: 1_000_000 },
]
const AUDIO_BITRATE = 128_000
const MAX_FRAME_RATE = 30
/** Below this much over what we aim at, compressing again only loses quality */
const TOLERANCE = 1.25
/** Where Android and QuickTime write the place and the camera */
const PLACE_KEY = "©xyz"
const CAMERA_KEY = "©mod"
/** Otherwise the time when it was sent would look like that of filming */
const NOTHING: MetadataTags = { creationTime: null }
/** Encoders do not hit the bitrate exactly */
const RESERVE = 1.05
const STATS_PACKETS = 200
/** The copy of a larger video is written to the disk, a phone has little memory */
const MAX_IN_MEMORY = 50 * 1024 * 1024

type Compressed = CompressedVideo | { maxSeconds: number }

const tell = (answer: CompressAnswer | ReadAnswer) => self.postMessage(answer)

function open(video: Blob): Input {
  return new Input({
    source: new BlobSource(video),
    formats: [MP4, QTFF, WEBM, MATROSKA],
  })
}

async function prepare({
  file,
  maxSize,
}: CompressRequest): Promise<Compressed> {
  const input = open(file)
  const track = (await input.canRead()) && (await input.getPrimaryVideoTrack())
  // Not a video, whatever its name says
  if (!track) return { video: file }

  const metadata = await readMetadata(input)
  if (maxSize !== undefined) {
    try {
      const compressed = await compress({ file, maxSize, input, track })
      if (compressed && "video" in compressed && metadata) {
        const video = await addMetadata(compressed.video, metadata)
        return { ...compressed, metadata: { ...metadata, video } }
      }
      if (compressed) return compressed
    } catch (e) {
      console.warn("The video keeps its size", e)
    }
  }
  const video = await dropMetadata(file, input)
  return { video, metadata: metadata && { ...metadata, video: file } }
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
    if (bytes.size > maxSize) continue
    if (bytes.size >= file.size) return undefined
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

/** `undefined` if it does not say where or when it was filmed */
async function readMetadata(input: Input): Promise<FileMetadata | undefined> {
  const { raw = {}, creationTime } = await input.getMetadataTags()
  const metadata: FileMetadata = {}
  if (creationTime) metadata.takenAt = creationTime.getTime()
  for (const [key, value] of Object.entries(raw)) {
    if (key === "loci" && value instanceof Uint8Array) {
      metadata.place = placeOf3gp(value)
    }
    if (typeof value !== "string") continue
    if (key === CAMERA_KEY || /model$/i.test(key)) metadata.camera = value
    if (key !== PLACE_KEY && !/location/i.test(key)) continue
    // Like +50.4501+030.5234/
    const [latitude, longitude] = value.match(/[+-]\d+(\.\d+)?/g) ?? []
    if (!latitude || !longitude) continue
    metadata.place = { latitude: +latitude, longitude: +longitude }
  }
  if (!metadata.place && metadata.takenAt === undefined) return undefined
  return metadata
}

/** In the format of older phones: a name that ends with a zero, then numbers */
function placeOf3gp(value: Uint8Array): FileMetadata["place"] {
  const NAME_AT = 6
  const at = value.indexOf(0, NAME_AT) + 2
  const view = new DataView(value.buffer, value.byteOffset, value.length)
  if (at < NAME_AT || at + 8 > value.length) return undefined
  return {
    longitude: view.getInt32(at) / 65536,
    latitude: view.getInt32(at + 4) / 65536,
  }
}

/** A copy of what was compressed that says it again */
async function addMetadata(file: File, metadata: FileMetadata): Promise<File> {
  const { place, takenAt, camera } = metadata
  const raw: Record<string, string> = {}
  if (camera) raw[CAMERA_KEY] = camera
  if (place) {
    const latitude = withSign(place.latitude, 2)
    raw[PLACE_KEY] = `${latitude}${withSign(place.longitude, 3)}/`
  }
  const tags: MetadataTags = { raw }
  if (takenAt !== undefined) tags.creationTime = new Date(takenAt)

  const input = new Input({ source: new BlobSource(file), formats: [MP4] })
  const format = new Mp4OutputFormat({ metadataFormat: "udta" })
  const bytes = await convert({ input, format, tags })
  return new File([bytes!], file.name, { type: file.type })
}

function withSign(degrees: number, digits: number): string {
  const [whole, rest] = Math.abs(degrees).toFixed(5).split(".")
  return `${degrees < 0 ? "-" : "+"}${whole.padStart(digits, "0")}.${rest}`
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
  tags?: MetadataTags
}): Promise<Blob | undefined> {
  const { input, format, video, audio, tags = NOTHING } = args
  const isLarge = (await input.source.getSize()) > MAX_IN_MEMORY
  const { target, read } = await openTarget(isLarge)
  const conversion = await Conversion.init({
    input,
    output: new Output({ format, target }),
    tracks: "primary",
    video,
    audio,
    tags,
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
  return await read()
}

interface OpenTarget {
  target: Target
  /** What was written, once it is finished */
  read: () => Promise<Blob>
}

async function openTarget(isLarge: boolean): Promise<OpenTarget> {
  if (!isLarge || !canKeepLargeFiles) {
    const target = new BufferTarget()
    return { target, read: async () => new Blob([target.buffer!]) }
  }
  const root = await navigator.storage.getDirectory()
  const folder = await root.getDirectoryHandle(TEMPORARY, { create: true })
  const file = await folder.getFileHandle(crypto.randomUUID(), { create: true })
  const handle = await (file as unknown as SyncFile).createSyncAccessHandle()
  const stream = new WritableStream<StreamTargetChunk>({
    write({ data, position }) {
      if (handle.write(data, { at: position }) === data.length) return
      throw new Error("There is no space left on this device.")
    },
    close: () => handle.close(),
    abort: () => handle.close(),
  })
  const target = new StreamTarget(stream, { chunked: true })
  return { target, read: () => file.getFile() }
}

/** Only in a worker, so not in the types of the page */
interface SyncFile {
  createSyncAccessHandle(): Promise<{
    write(bytes: Uint8Array, options: { at: number }): number
    close(): void
  }>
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

async function read({ readFrom }: ReadRequest): Promise<ReadAnswer> {
  const input = open(readFrom)
  if (!(await input.canRead())) return {}
  return { metadata: await readMetadata(input) }
}

self.onmessage = async ({
  data,
}: MessageEvent<CompressRequest | ReadRequest>) => {
  try {
    if ("readFrom" in data) tell(await read(data))
    else tell(await prepare(data))
  } catch (e) {
    tell({ error: e as Error })
  }
}
