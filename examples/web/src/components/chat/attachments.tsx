import { useState } from "react"
import { DownloadIcon, FileIcon, LoaderCircleIcon } from "lucide-react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import type { ZernoAttachment } from "@/service"
import {
  formatSize,
  isImage,
  saveAs,
  type ImageAttachment,
} from "@/lib/attachments"
import { cn } from "cn"
import { ImageViewer } from "./image-viewer"
import { Photo } from "./photo"

const MAX_WIDTH = 320
const MAX_HEIGHT = 320
const MIN_WIDTH = 160

// MARK: Photos

// The sizes come from the sender, so they are clamped. Known before the photo
// arrives, they keep the list from jumping
function singleSize({ width, height }: ImageAttachment["image"]) {
  const scale = Math.min(1, MAX_WIDTH / width, MAX_HEIGHT / height)
  const boxWidth = Math.max(Math.round(width * scale) || 0, MIN_WIDTH)
  const boxHeight = Math.max(Math.round(height * scale) || 0, 48)
  return { width: boxWidth, aspectRatio: `${boxWidth} / ${boxHeight}` }
}

function Photos({ photos }: { photos: ImageAttachment[] }) {
  const [viewing, setViewing] = useState<number | null>(null)
  const isAlbum = photos.length > 1

  return (
    <>
      <div
        className="grid max-w-full grid-cols-2 gap-0.5"
        style={{
          width: isAlbum ? MAX_WIDTH : singleSize(photos[0].image).width,
        }}
      >
        {photos.map((photo, i) => {
          // An odd album starts with a wide one
          const isWide = i === 0 && photos.length % 2 === 1
          return (
            <button
              key={photo.id}
              type="button"
              aria-label={`Open ${photo.name}`}
              onClick={() => setViewing(i)}
              style={isAlbum ? undefined : singleSize(photo.image)}
              className={cn(
                "relative max-w-full cursor-zoom-in overflow-hidden outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring focus-visible:after:ring-inset",
                isWide && "col-span-2",
                isAlbum && (isWide ? "aspect-video" : "aspect-4/3")
              )}
            >
              <Photo attachment={photo} fit={isAlbum ? "cover" : "contain"} />
            </button>
          )
        })}
      </div>
      <ImageViewer photos={photos} index={viewing} onIndexChange={setViewing} />
    </>
  )
}

// MARK: FileCard

function FileCard({ attachment }: { attachment: ZernoAttachment }) {
  const { service } = useAppContext()
  const [isLoading, setIsLoading] = useState(false)

  // Files can be large, so nothing is fetched until asked for
  const download = async () => {
    setIsLoading(true)
    try {
      saveAs(attachment.name, await service.channels.files.load(attachment))
    } catch (e) {
      toast.error(`Could not download ${attachment.name}`, {
        description: (e as Error).message,
      })
    }
    setIsLoading(false)
  }

  return (
    <Button
      variant="ghost"
      disabled={isLoading}
      aria-label={`Download ${attachment.name}`}
      onClick={download}
      className="h-auto w-72 max-w-full justify-start gap-2.5 rounded-none px-2.5 py-2 text-left font-normal disabled:opacity-100"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-foreground/10">
        <FileIcon className="size-4.5" />
      </span>
      <span className="grid min-w-0 flex-1 text-sm">
        <span className="truncate font-medium">{attachment.name}</span>
        <span className="text-xs text-muted-foreground">
          {formatSize(attachment.size)}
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

// MARK: Attachments

export function Attachments({
  attachments,
}: {
  attachments: ZernoAttachment[]
}) {
  const photos = attachments.filter(isImage)
  const files = attachments.filter((attachment) => !isImage(attachment))
  return (
    <>
      {photos.length > 0 && <Photos photos={photos} />}
      {files.map((file) => (
        <FileCard key={file.id} attachment={file} />
      ))}
    </>
  )
}
