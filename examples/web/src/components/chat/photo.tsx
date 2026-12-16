import { useMemo, useState } from "react"
import { ImageOffIcon } from "lucide-react"

import type { ZernoPhotoFile } from "@/service"
import { useFileChunks } from "@/hooks/use-file-chunks"
import { fileUrl } from "@/lib/file-url"
import { cn } from "cn"

export interface PhotoProps {
  file: ZernoPhotoFile
  fit: "cover" | "contain"
  className?: string
}

/** Fills its parent: a blurred preview first, then the photo over it */
export function Photo({ file, fit, className }: PhotoProps) {
  const { id, type, name, photo } = file
  const chunks = useFileChunks(file)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isBroken, setIsBroken] = useState(false)
  const preview = useMemo(
    () => fileUrl(`${id}-preview`, [photo.preview], "image/webp"),
    [id, photo.preview]
  )

  return (
    <>
      <img
        src={preview}
        alt=""
        className="absolute inset-0 size-full scale-110 object-cover blur-lg"
      />
      {isBroken && (
        <ImageOffIcon className="absolute inset-0 m-auto size-6 text-white drop-shadow" />
      )}
      {chunks && !isBroken && (
        <img
          src={fileUrl(id, chunks, type)}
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
