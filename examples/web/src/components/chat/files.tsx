import { useState } from "react"
import { DownloadIcon, FileIcon, LoaderCircleIcon } from "lucide-react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import {
  isPhoto,
  type ZernoFile,
  type ZernoPhoto,
  type ZernoPhotoFile,
} from "@/service"
import { downloadFile } from "@/lib/file-url"
import { formatSize } from "@/utilities"
import { cn } from "cn"
import { Photo } from "./photo"
import { PhotoViewer } from "./photo-viewer"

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
        {photos.map((file, i) => {
          // An odd album starts with a wide one
          const isWide = i === 0 && photos.length % 2 === 1
          return (
            <button
              key={file.id}
              type="button"
              aria-label={`Open ${file.name}`}
              onClick={() => setViewing(i)}
              style={isAlbum ? undefined : photoSize(file.photo)}
              className={cn(
                "relative max-w-full cursor-zoom-in overflow-hidden outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset",
                isWide && "col-span-2",
                isAlbum && (isWide ? "aspect-video" : "aspect-4/3")
              )}
            >
              <Photo file={file} fit={isAlbum ? "cover" : "contain"} />
            </button>
          )
        })}
      </div>
      <PhotoViewer photos={photos} index={viewing} onIndexChange={setViewing} />
    </>
  )
}

// MARK: FileCard

function FileCard({ file }: { file: ZernoFile }) {
  const { service } = useAppContext()
  const [isLoading, setIsLoading] = useState(false)

  // Files can be large, so nothing is fetched until asked for
  const download = async () => {
    setIsLoading(true)
    try {
      downloadFile(file.name, await service.channels.files.load(file))
    } catch (e) {
      toast.error(`Could not download ${file.name}`, {
        description: (e as Error).message,
      })
    }
    setIsLoading(false)
  }

  return (
    <Button
      variant="ghost"
      disabled={isLoading}
      aria-label={`Download ${file.name}`}
      onClick={download}
      className="h-auto w-72 max-w-full justify-start gap-2.5 rounded-none px-2.5 py-2 text-left font-normal disabled:opacity-100"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/10">
        <FileIcon className="size-4.5" />
      </span>
      <span className="grid min-w-0 flex-1 text-sm">
        <span className="truncate font-medium">{file.name}</span>
        <span className="text-xs text-muted-foreground">
          {formatSize(file.size)}
          {isLoading && ", downloading…"}
        </span>
      </span>
      {isLoading ? (
        <LoaderCircleIcon className="animate-spin text-muted-foreground" />
      ) : (
        <DownloadIcon className="text-muted-foreground" />
      )}
    </Button>
  )
}

// MARK: Files

/** The files of a message: photos together, then the rest */
export function Files({ files }: { files: ZernoFile[] }) {
  const photos = files.filter(isPhoto)
  const others = files.filter((file) => !isPhoto(file))
  return (
    <>
      {photos.length > 0 && <Photos photos={photos} />}
      {others.map((file) => (
        <FileCard key={file.id} file={file} />
      ))}
    </>
  )
}
