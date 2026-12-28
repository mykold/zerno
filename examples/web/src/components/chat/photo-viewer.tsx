import { useEffect, useRef, useState } from "react"
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  DownloadIcon,
  InfoIcon,
  XIcon,
} from "lucide-react"
import { Dialog as DialogPrimitive } from "radix-ui"

import { Button } from "@/components/ui/button"
import type { ZernoPhotoFile } from "@/service"
import { useFile } from "@/hooks/files"
import { downloadFile } from "@/lib/file-url"
import { cn } from "cn"
import { FileDetails } from "./file-details"
import { Photo } from "./photo"

const SWIPE_PX = 50

export interface PhotoViewerProps {
  photos: ZernoPhotoFile[]
  /** `null` closes it */
  index: number | null
  onIndexChange: (index: number | null) => void
}

export function PhotoViewer({
  photos,
  index,
  onIndexChange,
}: PhotoViewerProps) {
  return (
    <DialogPrimitive.Root
      open={index !== null}
      onOpenChange={(open) => !open && onIndexChange(null)}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
        {index !== null && (
          <PhotoViewerContent
            photos={photos}
            index={index}
            onIndexChange={onIndexChange}
          />
        )}
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  )
}

function PhotoViewerContent({
  photos,
  index,
  onIndexChange,
}: PhotoViewerProps & { index: number }) {
  const file = photos[index]
  const [state, request] = useFile(file)
  const isWaiting = state.status === "waiting"
  // Looking at a photo is asking for it
  useEffect(() => {
    if (isWaiting) request()
  })
  const touchX = useRef<number>(null)
  const [hasDetails, setHasDetails] = useState(false)

  const move = (step: number) => {
    const next = index + step
    if (next >= 0 && next < photos.length) onIndexChange(next)
  }

  const { width, height } = file.photo

  return (
    <DialogPrimitive.Content
      aria-describedby={undefined}
      // Portalled, yet its events still bubble to the message: a right click
      // would open the message's menu
      onContextMenu={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "ArrowLeft") move(-1)
        if (e.key === "ArrowRight") move(1)
      }}
      onTouchStart={(e) => {
        touchX.current = e.touches.length === 1 ? e.touches[0].clientX : null
      }}
      onTouchEnd={(e) => {
        if (touchX.current === null) return
        const moved = e.changedTouches[0].clientX - touchX.current
        if (Math.abs(moved) > SWIPE_PX) move(moved > 0 ? -1 : 1)
      }}
      className="fixed inset-0 z-50 flex flex-col text-white outline-none select-none"
    >
      <div className="flex shrink-0 items-center gap-1 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <DialogPrimitive.Title className="min-w-0 flex-1 truncate px-2 text-sm font-medium">
          {file.name}
          {photos.length > 1 && (
            <span className="ml-2 font-normal text-white/60 tabular-nums">
              {index + 1} of {photos.length}
            </span>
          )}
        </DialogPrimitive.Title>
        <Button
          variant="ghost"
          size="icon"
          aria-label={hasDetails ? "Hide details" : "Show details"}
          aria-expanded={hasDetails}
          onClick={() => setHasDetails(!hasDetails)}
          className="hover:bg-white/15 hover:text-white aria-expanded:bg-white/15 aria-expanded:text-white dark:hover:bg-white/15"
        >
          <InfoIcon />
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Download"
          disabled={state.status !== "loaded"}
          onClick={() => {
            if (state.status === "loaded") downloadFile(file.name, state.chunks)
          }}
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
        className={cn(
          "flex min-h-0 flex-1 flex-col [--details:0rem] md:flex-row",
          hasDetails && "max-md:[--details:16rem]"
        )}
      >
        <div
          className="relative flex min-h-0 flex-1 items-center justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:px-16"
          onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
        >
          <div
            key={file.id}
            className="relative max-h-full max-w-full overflow-hidden"
            style={{
              aspectRatio: `${width} / ${height}`,
              width: `min(${width}px, 100%, calc((100dvh - 5rem - var(--details)) * ${width / height}))`,
            }}
          >
            <Photo file={file} fit="contain" />
          </div>
          {photos.length > 1 && (
            <>
              <StepButton
                side="left"
                disabled={index === 0}
                onClick={() => move(-1)}
              />
              <StepButton
                side="right"
                disabled={index === photos.length - 1}
                onClick={() => move(1)}
              />
            </>
          )}
        </div>
        {hasDetails && (
          <aside
            aria-label="Details"
            className="dark shrink-0 overflow-y-auto border-t bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-foreground select-text max-md:h-(--details) md:w-80 md:border-t-0 md:border-l"
          >
            <FileDetails file={file} />
          </aside>
        )}
      </div>
    </DialogPrimitive.Content>
  )
}

function StepButton({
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
      className={cn(
        "absolute top-1/2 -translate-y-1/2 rounded-full bg-black/50 hover:bg-white/15 hover:text-white dark:hover:bg-white/15",
        side === "left" ? "left-3" : "right-3"
      )}
      {...props}
    >
      {side === "left" ? <ChevronLeftIcon /> : <ChevronRightIcon />}
    </Button>
  )
}
