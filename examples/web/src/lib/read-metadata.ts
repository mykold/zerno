import type { ZernoFile } from "@/service"
import { isVideoFile, readVideoMetadata } from "./compress-video"
import { isPhotoFile, readExif } from "./exif"
import type { FileMetadata } from "./metadata"

/** What a file that others sent says about itself, `undefined` if nothing */
export async function readMetadata(
  file: ZernoFile,
  chunks: (Uint8Array | Blob)[]
): Promise<FileMetadata | undefined> {
  const blob = new Blob(chunks as BlobPart[])
  if (isPhotoFile(file))
    return readExif(new Uint8Array(await blob.arrayBuffer()))
  if (isVideoFile(file)) return await readVideoMetadata(blob)
  return undefined
}
