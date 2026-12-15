import { useRef } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  XIcon,
} from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"
import { useDocument } from "zerno-react"

import { Button } from "@/components/ui/button"
import { readFile, type ZernoFilePage } from "@/service"
import { saveAs, type ImageAttachment } from "@/lib/attachments"
import { Photo } from "./photo"

const SWIPE_PX = 50

export interface ImageViewerProps {
  photos: ImageAttachment[]
  /** `null` closes it */
  index: number | null
  onIndexChange: (index: number | null) => void
}

export function ImageViewer({
  photos,
  index,
  onIndexChange,
}: ImageViewerProps) {
  return (
    <DialogPrimitive.Root
      open={index !== null}
      onOpenChange={(open) => !open && onIndexChange(null)}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        {index !== null && (
          <Viewer photos={photos} index={index} onIndexChange={onIndexChange} />
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function Viewer({
  photos,
  index,
  onIndexChange,
}: ImageViewerProps & { index: number }) {
  const photo = photos[index]
  const [page] = useDocument<ZernoFilePage>(photo.page, { suspense: false })
  const chunks = page && readFile(page, photo)
  const touchX = useRef<number>(null)

  const go = (step: number) => {
    const next = index + step
    if (next >= 0 && next < photos.length) onIndexChange(next)
  }

  const { width, height } = photo.image

  return (
    <DialogPrimitive.Content
      aria-describedby={undefined}
      // Portalled, yet its events still bubble to the message: a right click
      // would open the message's menu
      onContextMenu={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") go(-1)
        if (e.key === "ArrowRight") go(1)
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const moved = e.changedTouches[0].clientX - touchX.current
        if (Math.abs(moved) > SWIPE_PX) go(moved > 0 ? -1 : 1)
      }}
      className="fixed inset-0 z-50 flex flex-col text-white outline-none select-none"
    >
      <div className="flex shrink-0 items-center gap-1 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <DialogPrimitive.Title className="min-w-0 flex-1 truncate px-2 text-sm font-medium">
          {photo.name}
          {photos.length > 1 && (
            <span className="ml-2 font-normal text-white/60 tabular-nums">
              {index + 1} of {photos.length}
            </span>
          )}
        </DialogPrimitive.Title>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Download"
          disabled={!chunks}
          onClick={() => saveAs(photo.name, chunks!)}
          className="hover:bg-white/15 hover:text-white dark:hover:bg-white/15"
        >
          <DownloadIcon />
        </Button>
        <DialogPrimitive.Close asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Close"
            className="hover:bg-white/15 hover:text-white dark:hover:bg-white/15"
          >
            <XIcon />
          </Button>
        </DialogPrimitive.Close>
      </div>
      <div
        className="relative flex min-h-0 flex-1 items-center justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-16"
        onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
      >
        <div
          key={photo.id}
          className="relative max-h-full max-w-full overflow-hidden"
          style={{
            aspectRatio: `${width} / ${height}`,
            width: `min(${width}px, 100%, calc((100dvh - 5rem) * ${width / height}))`,
          }}
        >
          <Photo attachment={photo} fit="contain" />
        </div>
        {photos.length > 1 && (
          <>
            <Step side="left" disabled={index === 0} onClick={() => go(-1)} />
            <Step
              side="right"
              disabled={index === photos.length - 1}
              onClick={() => go(1)}
            />
          </>
        )}
      </div>
    </DialogPrimitive.Content>
  )
}

function Step({
  side,
  ...props
}: {
  side: "left" | "right"
  disabled: boolean
  onClick: () => void
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={
        "absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 hover:bg-white/15 hover:text-white dark:hover:bg-white/15 " +
        (side === "left" ? "left-3" : "right-3")
      }
      {...props}
    >
      {side === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
    </Button>
  )
}
