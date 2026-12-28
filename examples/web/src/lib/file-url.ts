/** What is in memory, or on the disk */
type Chunk = Uint8Array | Blob

function blobOf(chunks: Chunk[], type: string): Blob {
  return new Blob(
    chunks.map((chunk) => chunk.slice() as BlobPart),
    { type }
  )
}

const urls = new Map<string /* ZernoFile.id */, string>()

// Kept while the app is open: a photo scrolled back to shows at once
export function fileUrl(id: string, chunks: Chunk[], type: string): string {
  let url = urls.get(id)
  if (!url) {
    url = URL.createObjectURL(blobOf(chunks, type))
    urls.set(id, url)
  }
  return url
}

export function downloadFile(name: string, chunks: Chunk[]) {
  // Never the sender's type, which could be a page with scripts
  const url = URL.createObjectURL(blobOf(chunks, "application/octet-stream"))
  const link = document.createElement("a")
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
