import { useMemo, useState } from "react"
import {
  ArrowDownIcon,
  CloudOffIcon,
  ImageOffIcon,
  LoaderCircleIcon,
} from "lucide-react"

import type { ZernoPhotoFile } from "@/service"
import { useFile } from "@/hooks/files"
import { useRelayOffline } from "@/hooks/relay"
import { fileUrl } from "@/lib/file-url"
import { formatSize } from "@/utilities"
import { cn } from "cn"

export interface PhotoProps {
  file: ZernoPhotoFile
  fit: "cover" | "contain"
  /** Whether it says that the photo is loading or waits for a tap */
  hasStatus?: boolean
  className?: string
}

/** Fills its parent: a blurred preview first, then the photo over it */
export function Photo({ file, fit, hasStatus = true, className }: PhotoProps) {
  const { id, type, name, photo } = file
  const [state] = useFile(file)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isBroken, setIsBroken] = useState(false)
  const preview = useMemo(
    () => fileUrl(`${id}-preview`, [photo.preview], "image/webp"),
    [id, photo.preview]
  )

  return (
    <>
      {photo.preview.length > 0 ? (
        <img
          src={preview}
          alt=""
          className="absolute inset-0 size-full scale-110 object-cover blur-lg"
        />
      ) : (
        !isLoaded && <span className="absolute inset-0 bg-muted" />
      )}
      {isBroken && (
        <ImageOffIcon className="absolute inset-0 m-auto size-6 text-white drop-shadow" />
      )}
      {hasStatus && state.status === "waiting" && (
        <PhotoStatus>
          <ArrowDownIcon className="size-3.5" />
          {formatSize(file.size)}
        </PhotoStatus>
      )}
      {hasStatus && state.status === "loading" && <LoadingStatus />}
      {state.status === "loaded" && !isBroken && (
        <img
          src={fileUrl(id, state.chunks, type)}
          alt={name}
          draggable={false}
          onLoad={() => setIsLoaded(true)}
          onError={() => setIsBroken(true)}
          className={cn(
            "absolute inset-0 size-full transition-opacity duration-150",
            fit === "cover" ? "object-cover" : "object-contain",
            !isLoaded && "opacity-0",
            className
          )}
        />
      )}
    </>
  )
}

function LoadingStatus() {
  const isOffline = useRelayOffline()
  if (isOffline) {
    return (
      <PhotoStatus>
        <CloudOffIcon className="size-3.5" />
        Offline
      </PhotoStatus>
    )
  }
  return (
    <PhotoStatus className="delay-700">
      <LoaderCircleIcon className="size-3.5 animate-spin" />
      Loading
    </PhotoStatus>
  )
}

interface PhotoStatusProps {
  className?: string
  children: React.ReactNode
}

function PhotoStatus({ className, children }: PhotoStatusProps) {
  return (
    <span className="absolute inset-0 grid place-items-center">
      <span
        // Late, so a photo that shows up at once does not flash it
        className={cn(
          "flex animate-in items-center gap-1 rounded-full bg-black/65 px-2.5 py-1 text-xs font-medium text-white tabular-nums delay-200 fill-mode-backwards fade-in",
          className
        )}
      >
        {children}
      </span>
    </span>
  )
}
