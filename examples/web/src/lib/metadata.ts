import type { ZernoUnsentFile } from "@/service"

/** What a camera wrote into a photo or a video */
export interface FileMetadata {
  place?: { latitude: number; longitude: number }
  takenAt?: number
  camera?: string
}

/** What was removed from a file, if you choose to send it */
export interface RemovedMetadata extends FileMetadata {
  /** The whole file with it */
  bytes: Uint8Array | Blob
  /** Only of a photo, for when it is edited */
  exif?: Uint8Array
}

/** A picked file, `bytes` are without the metadata */
export interface UnsentFile extends Omit<ZernoUnsentFile, "metadata"> {
  metadata?: RemovedMetadata
  /** Missing is as in the privacy settings */
  keepsMetadata?: boolean
}

/** The file as others get it, `isKept` is what the privacy settings say */
export function chooseMetadata(
  file: UnsentFile,
  isKept: boolean
): ZernoUnsentFile {
  const { metadata, keepsMetadata = isKept, ...clean } = file
  if (!metadata || !keepsMetadata) return clean
  return { ...clean, bytes: metadata.bytes }
}
