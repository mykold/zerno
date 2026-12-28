import { useState } from "react"
import { DownloadIcon, FileIcon, LoaderCircleIcon } from "lucide-react"
import type { AutomergeUrl } from "@automerge/automerge-repo"

import { Button } from "@/components/ui/button"
import {
  isPhoto,
  isSticker,
  isVideo,
  isVoice,
  type ZernoFile,
  type ZernoPhoto,
  type ZernoPhotoFile,
} from "@/service"
import { useDownloadFile, useFile } from "@/hooks/files"
import { useRelayOffline } from "@/hooks/relay"
import { formatSize } from "@/utilities"
import { cn } from "cn"
import { Photo } from "./photo"
import { PhotoViewer } from "./photo-viewer"
import { StickerMessage } from "./sticker-message"
import { VideoMessage } from "./video-message"
import { VoiceMessage } from "./voice-message"

const MAX_WIDTH = 320
const MAX_HEIGHT = 320
const MIN_WIDTH = 160

// MARK: Photos

// The sizes come from the sender, so they are clamped. Known before the photo
// arrives, they keep the list from jumping
function photoSize({ width, height }: ZernoPhoto) {
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height)
  const boxWidth = Math.max(Math.round(width * scale) || 0, MIN_WIDTH)
  const boxHeight = Math.max(Math.round(height * scale) || 0, 48)
  return { width: boxWidth, aspectRatio: `${boxWidth} / ${boxHeight}` }
}

interface PhotoTileProps {
  file: ZernoPhotoFile
  isAlbum: boolean
  /** An odd album starts with a wide one */
  isWide: boolean
  onOpen: () => void
  /** Its size, when it is not in a message */
  style?: React.CSSProperties
  className?: string
}

export function PhotoTile({
  file,
  isAlbum,
  isWide,
  onOpen,
  style = isAlbum ? undefined : photoSize(file.photo),
  className,
}: PhotoTileProps) {
  const [state, request] = useFile(file)
  const isWaiting = state.status === "waiting"

  return (
    <button
      type="button"
      aria-label={
        isWaiting
          ? `Load ${file.name}, ${formatSize(file.size)}`
          : `Open ${file.name}`
      }
      onClick={isWaiting ? request : onOpen}
      style={style}
      className={cn(
        "relative max-w-full overflow-hidden outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset",
        !isWaiting && "cursor-zoom-in",
        isWide && "col-span-2",
        isAlbum && (isWide ? "aspect-video" : "aspect-4/3"),
        className
      )}
    >
      <Photo file={file} fit={isAlbum ? "cover" : "contain"} />
    </button>
  )
}

function Photos({ photos }: { photos: ZernoPhotoFile[] }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const isAlbum = photos.length > 1

  return (
    <>
      <div
        className="grid max-w-full grid-cols-2 gap-0.5"
        style={{
          width: isAlbum ? MAX_WIDTH : photoSize(photos[0].photo).width,
        }}
      >
        {photos.map((file, i) => (
          <PhotoTile
            key={file.id}
            file={file}
            isAlbum={isAlbum}
            isWide={i === 0 && photos.length % 2 === 1}
            onOpen={() => setViewing(i)}
          />
        ))}
      </div>
      <PhotoViewer photos={photos} index={viewing} onIndexChange={setViewing} />
    </>
  )
}

// MARK: FileCard

export function FileCard({
  file,
  className,
}: {
  file: ZernoFile
  className?: string
}) {
  const [state] = useFile(file)
  const downloadFile = useDownloadFile()
  const [isDownloading, setIsDownloading] = useState(false)
  const isOffline = useRelayOffline()

  let status = formatSize(file.size)
  if (state.status === "waiting") status += ", not loaded"
  if (state.status === "loading")
    status += isOffline ? ", offline" : ", loading…"

  const download = async () => {
    setIsDownloading(true)
    await downloadFile(file)
    setIsDownloading(false)
  }

  return (
    <Button
      variant="ghost"
      disabled={isDownloading}
      aria-label={`Download ${file.name}`}
      onClick={download}
      className={cn(
        "h-auto w-72 max-w-full justify-start gap-2.5 rounded-none px-2.5 py-2 text-left font-normal disabled:opacity-100",
        className
      )}
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/10">
        <FileIcon className="size-4.5" />
      </span>
      <span className="grid min-w-0 flex-1 text-sm">
        <span className="truncate font-medium">{file.name}</span>
        <span className="text-xs text-muted-foreground">{status}</span>
      </span>
      {isDownloading ? (
        <LoaderCircleIcon className="animate-spin text-muted-foreground" />
      ) : (
        <DownloadIcon className="text-muted-foreground" />
      )}
    </Button>
  )
}

// MARK: Files

export interface FilesProps {
  files: ZernoFile[]
  /** The list with the message, when you can change it */
  ownListUrl?: AutomergeUrl
}

/** The files of a message: photos together, then the rest */
export function Files({ files, ownListUrl }: FilesProps) {
  const stickers = files.filter(isSticker)
  const photos = files.filter(isPhoto).filter((file) => !isSticker(file))
  const videos = files.filter(isVideo)
  const others = files.filter((file) => !isPhoto(file) && !isVideo(file))
  return (
    <>
      {stickers.map((file) => (
        <StickerMessage key={file.id} file={file} />
      ))}
      {photos.length > 0 && <Photos photos={photos} />}
      {videos.map((file) => (
        <VideoMessage
          key={file.id}
          file={file}
          style={photoSize(file.video.poster.photo)}
        />
      ))}
      {others.map((file) =>
        isVoice(file) ? (
          <VoiceMessage key={file.id} file={file} ownListUrl={ownListUrl} />
        ) : (
          <FileCard key={file.id} file={file} />
        )
      )}
    </>
  )
}
