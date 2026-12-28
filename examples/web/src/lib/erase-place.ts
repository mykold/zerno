const GPS_TAG = 0x8825
const ENTRY_SIZE = 12
/** The sizes of the types of TIFF, by their number */
const TYPE_SIZES = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8]

/**
 * Erases where a photo was taken in a file that cannot be drawn anew, such as
 * HEIC in Chrome. Everything keeps its position, so the photo still opens.
 */
export function erasePlace(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let at = 0; at + 8 <= bytes.length; at++) {
    const isLittle = view.getUint32(at) === 0x49492a00
    if (isLittle || view.getUint32(at) === 0x4d4d002a) {
      eraseGps(new DataView(view.buffer, view.byteOffset + at), isLittle)
    }
  }
  eraseXmp(bytes)
}

/** `tiff` starts at the header that all its addresses count from */
function eraseGps(tiff: DataView, isLittle: boolean) {
  const first = tiff.getUint32(4, isLittle)
  for (const entry of entriesAt(tiff, first, isLittle)) {
    if (tiff.getUint16(entry, isLittle) !== GPS_TAG) continue

    const gps = tiff.getUint32(entry + 8, isLittle)
    for (const entry of entriesAt(tiff, gps, isLittle)) {
      const type = tiff.getUint16(entry + 2, isLittle)
      const size = (TYPE_SIZES[type] ?? 0) * tiff.getUint32(entry + 4, isLittle)
      if (size > 4) erase(tiff, tiff.getUint32(entry + 8, isLittle), size)
      erase(tiff, entry, ENTRY_SIZE)
    }
    // A list without entries
    erase(tiff, gps, 2)
  }
}

/** Empty where it is no list, the header may be a chance in a picture */
function entriesAt(tiff: DataView, at: number, isLittle: boolean): number[] {
  if (at < 8 || at + 2 > tiff.byteLength) return []
  const count = tiff.getUint16(at, isLittle)
  if (at + 2 + count * ENTRY_SIZE > tiff.byteLength) return []
  return Array.from({ length: count }, (_, i) => at + 2 + i * ENTRY_SIZE)
}

function erase(tiff: DataView, at: number, size: number) {
  if (at + size > tiff.byteLength) return
  new Uint8Array(tiff.buffer, tiff.byteOffset + at, size).fill(0)
}

/** The same place as text, which editors of photos write */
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
