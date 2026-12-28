import type { FileMetadata } from "./metadata"

const TAG = {
  make: 0x010f,
  model: 0x0110,
  orientation: 0x0112,
  software: 0x0131,
  changedAt: 0x0132,
  artist: 0x013b,
  exif: 0x8769,
  gps: 0x8825,
  takenAt: 0x9003,
  interop: 0xa005,
}
/** Of the list of the place */
const GPS_TAG = {
  latitudeRef: 1,
  latitude: 2,
  longitudeRef: 3,
  longitude: 4,
}
const OWN_TAGS = [TAG.make, TAG.model, TAG.changedAt, TAG.exif, TAG.gps]
const TEXT_TAGS = [TAG.make, TAG.model, TAG.software, TAG.changedAt, TAG.artist]
const ENTRY_SIZE = 12
/** The sizes of the types of TIFF, by their number */
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]
/** A part of a JPEG says its size in two bytes */
const MAX_EXIF_SIZE = 65_000

/** Not every system knows the type of these */
const PHOTO_NAME = /\.(heic|heif|avif|dng|tiff?)$/i

export function isPhotoFile({ name, type }: { name: string; type: string }) {
  if (type === "image/svg+xml") return false
  return type.startsWith("image/") || PHOTO_NAME.test(name)
}

interface Entry {
  at: number
  tag: number
  valueAt: number
  size: number
}

/** A list of tags as in TIFF, all its addresses count from its header */
class Exif {
  private view: DataView
  private isLittle: boolean
  main: Entry[]
  exif: Entry[]
  gps: Entry[]

  constructor(bytes: Uint8Array) {
    const { buffer, byteOffset, byteLength } = bytes
    this.view = new DataView(buffer, byteOffset, byteLength)
    this.isLittle = bytes[0] === 0x49
    this.main = this.entriesAt(this.view.getUint32(4, this.isLittle))
    this.exif = this.listOf(this.main, TAG.exif)
    this.gps = this.listOf(this.main, TAG.gps)
  }

  /** Empty where it is no list, the header may be a chance in a picture */
  private entriesAt(start: number): Entry[] {
    const { view, isLittle } = this
    if (start < 8 || start + 2 > view.byteLength) return []
    const count = view.getUint16(start, isLittle)
    if (start + 2 + count * ENTRY_SIZE > view.byteLength) return []

    const entries: Entry[] = []
    for (let i = 0; i < count; i++) {
      const at = start + 2 + i * ENTRY_SIZE
      const typeSize = TYPE_SIZES[view.getUint16(at + 2, isLittle)] ?? 0
      const size = typeSize * view.getUint32(at + 4, isLittle)
      const valueAt = size > 4 ? view.getUint32(at + 8, isLittle) : at + 8
      if (valueAt + size > view.byteLength) continue
      entries.push({ at, tag: view.getUint16(at, isLittle), valueAt, size })
    }
    return entries
  }

  private listOf(entries: Entry[], tag: number): Entry[] {
    const entry = entries.find((entry) => entry.tag === tag)
    if (!entry) return []
    return this.entriesAt(this.view.getUint32(entry.valueAt, this.isLittle))
  }

  private bytesOf({ valueAt, size }: Entry): Uint8Array {
    const { buffer, byteOffset } = this.view
    return new Uint8Array(buffer, byteOffset + valueAt, size)
  }

  private text(entries: Entry[], tag: number): string | undefined {
    const entry = entries.find((entry) => entry.tag === tag)
    if (!entry) return undefined
    const text = new TextDecoder().decode(this.bytesOf(entry))
    return text.split("\0")[0].trim() || undefined
  }

  /** Degrees, minutes and seconds, each a fraction */
  private degrees(tag: number, refTag: number): number {
    const entry = this.gps.find((entry) => entry.tag === tag)
    if (!entry || entry.size < 24) return NaN
    let degrees = 0
    for (const [i, unit] of [1, 60, 3600].entries()) {
      const at = entry.valueAt + i * 8
      const top = this.view.getUint32(at, this.isLittle)
      const bottom = this.view.getUint32(at + 4, this.isLittle)
      if (top > 0) degrees += top / bottom / unit
    }
    const isNegative = /[SW]/.test(this.text(this.gps, refTag) ?? "")
    return isNegative ? -degrees : degrees
  }

  read(): FileMetadata {
    const metadata: FileMetadata = {}
    const { latitude, latitudeRef, longitude, longitudeRef } = GPS_TAG
    const place = {
      latitude: this.degrees(latitude, latitudeRef),
      longitude: this.degrees(longitude, longitudeRef),
    }
    if (isFinite(place.latitude) && isFinite(place.longitude)) {
      metadata.place = place
    }
    const date =
      this.text(this.exif, TAG.takenAt) ?? this.text(this.main, TAG.changedAt)
    // 2026:12:28 14:32:00, where it was taken
    const [day, time] = date?.split(" ") ?? []
    const takenAt = Date.parse(`${day?.replaceAll(":", "-")}T${time}`)
    if (!isNaN(takenAt)) metadata.takenAt = takenAt
    const camera = this.text(this.main, TAG.model)
    if (camera) metadata.camera = camera
    return metadata
  }

  /** Without the small picture, which may show what was cut off since */
  copy(): Uint8Array | undefined {
    const interop = this.listOf(this.exif, TAG.interop)
    let end = 0
    for (const list of [this.main, this.exif, this.gps, interop]) {
      for (const { at, valueAt, size } of list) {
        // After the last entry is the address of the next list
        end = Math.max(end, at + ENTRY_SIZE + 4, valueAt + size)
      }
    }
    if (end > MAX_EXIF_SIZE) return undefined

    const { buffer, byteOffset } = this.view
    const copy = new Uint8Array(end)
    copy.set(new Uint8Array(buffer, byteOffset).subarray(0, end))
    const view = new DataView(copy.buffer)
    view.setUint32(this.main[this.main.length - 1].at + ENTRY_SIZE, 0)
    const turned = this.main.find(({ tag }) => tag === TAG.orientation)
    // The picture is drawn upright
    if (turned) view.setUint16(turned.valueAt, 1, this.isLittle)
    return copy
  }

  erase() {
    for (const entry of [...this.exif, ...this.gps]) {
      this.bytesOf(entry).fill(0)
      this.bytesOf({ ...entry, valueAt: entry.at, size: ENTRY_SIZE }).fill(0)
    }
    // Lists without entries
    for (const [first] of [this.exif, this.gps]) {
      if (first) this.view.setUint16(first.at - 2, 0)
    }
    for (const entry of this.main) {
      if (TEXT_TAGS.includes(entry.tag)) this.bytesOf(entry).fill(0)
    }
  }
}

/** Every format of photos has it somewhere inside, some more than once */
function* exifsOf(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 0; at + 8 <= bytes.length; at++) {
    const header = view.getUint32(at)
    if (header !== 0x49492a00 && header !== 0x4d4d002a) continue
    const exif = new Exif(bytes.subarray(at))
    if (exif.main.some(({ tag }) => OWN_TAGS.includes(tag))) yield exif
  }
}

/** `undefined` if it does not say where or when the photo was taken */
export function readExif(
  bytes: Uint8Array
): (FileMetadata & { exif?: Uint8Array }) | undefined {
  for (const exif of exifsOf(bytes)) {
    const metadata = exif.read()
    if (metadata.place || metadata.takenAt !== undefined) {
      return { ...metadata, exif: exif.copy() }
    }
  }
  return undefined
}

/**
 * Erases the metadata in a photo that cannot be drawn anew, such as HEIC in
 * Chrome. Everything keeps its position, so the photo still opens.
 */
export function eraseExif(bytes: Uint8Array) {
  for (const exif of exifsOf(bytes)) exif.erase()
  eraseXmp(bytes)
}

/** The same as text, which editors of photos write */
function eraseXmp(bytes: Uint8Array) {
  const text = new TextDecoder("latin1").decode(bytes)
  const end = "</x:xmpmeta>"
  let from = text.indexOf("<x:xmpmeta")
  while (from !== -1) {
    const to = text.indexOf(end, from)
    if (to === -1) return
    bytes.fill(0x20, from, to + end.length)
    from = text.indexOf("<x:xmpmeta", to)
  }
}

export interface DrawnPhoto {
  bytes: Uint8Array
  type: string /* MIME */
  width: number
  height: number
}

/** `undefined` where the format of the photo has no simple place for it */
export function addExif(
  photo: DrawnPhoto,
  exif: Uint8Array
): Uint8Array | undefined {
  if (photo.type === "image/jpeg") return addToJpeg(photo.bytes, exif)
  if (photo.type === "image/webp") return addToWebp(photo, exif)
  return undefined
}

const encoder = new TextEncoder()

function addToJpeg(bytes: Uint8Array, exif: Uint8Array): Uint8Array {
  const start = new Uint8Array([
    0xff,
    0xe1,
    0,
    0,
    ...encoder.encode("Exif\0\0"),
  ])
  new DataView(start.buffer).setUint16(2, start.length - 2 + exif.length)
  return join([bytes.subarray(0, 2), start, exif, bytes.subarray(2)])
}

/** Only an extended file can have it, a browser often writes a simple one */
function addToWebp(photo: DrawnPhoto, exif: Uint8Array): Uint8Array {
  const { bytes, width, height } = photo
  let parts = bytes.subarray(12)
  if (new TextDecoder().decode(parts.subarray(0, 4)) !== "VP8X") {
    const about = new Uint8Array(10)
    const view = new DataView(about.buffer)
    // A side takes three bytes, of which ours need two
    view.setUint16(4, width - 1, true)
    view.setUint16(7, height - 1, true)
    parts = join([webpPart("VP8X", about), parts])
  }
  const HAS_EXIF = 0x08
  parts = join([parts, webpPart("EXIF", exif)])
  parts[8] |= HAS_EXIF

  const file = join([bytes.subarray(0, 12), parts])
  new DataView(file.buffer).setUint32(4, file.length - 8, true)
  return file
}

function webpPart(name: string, content: Uint8Array): Uint8Array {
  const size = new Uint8Array(4)
  new DataView(size.buffer).setUint32(0, content.length, true)
  const padding = new Uint8Array(content.length % 2)
  return join([encoder.encode(name), size, content, padding])
}

function join(parts: Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
  let at = 0
  for (const part of parts) {
    joined.set(part, at)
    at += part.length
  }
  return joined
}
