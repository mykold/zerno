import { useMemo, useState } from "react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { FileCard, PhotoTile } from "@/components/chat/files"
import { PhotoViewer } from "@/components/chat/photo-viewer"
import type { FileLink } from "@/lib/channel-link"
import { isPhoto, type ZernoPhotoFile } from "@/service"

const MAX_HEIGHT = 440

export interface NoteFileProps {
  link: FileLink
  /** Next to another one */
  isHalf: boolean
}

/** A photo or a file in the text of a note */
export function NoteFile({ link, isHalf }: NoteFileProps) {
  const { workspace } = useAppContext()
  const { channelUrl, file } = link
  const isMine = useDocSelector(workspace, (d) =>
    d.channelUrls.includes(channelUrl)
  )
  if (!isMine) return <span className="text-muted-foreground">{file.name}</span>
  if (isPhoto(file)) return <NotePhoto file={file} isHalf={isHalf} />
  return (
    <span className="block overflow-hidden rounded-lg border">
      <FileCard file={file} className="w-full" />
    </span>
  )
}

function NotePhoto({
  file,
  isHalf,
}: {
  file: ZernoPhotoFile
  isHalf: boolean
}) {
  const [viewing, setViewing] = useState<number | null>(null)
  const photos = useMemo(() => [file], [file])
  // Known before the photo comes, so the text does not jump
  const ratio = file.photo.width / file.photo.height
  const style = {
    width: `min(100%, ${Math.max(Math.round(MAX_HEIGHT * ratio), 48)}px)`,
    aspectRatio: String(Math.min(ratio, 10)),
  }

  return (
    <>
      <PhotoTile
        file={file}
        isAlbum={isHalf}
        isWide={false}
        onOpen={() => setViewing(0)}
        style={isHalf ? { width: "100%" } : style}
        className="block rounded-lg"
      />
      <PhotoViewer photos={photos} index={viewing} onIndexChange={setViewing} />
    </>
  )
}
