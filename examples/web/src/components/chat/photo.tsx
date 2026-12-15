import { useMemo, useState } from "react"
import { ImageOffIcon } from "lucide-react"
import { useDocument } from "zerno-react"

import { readFile, type ZernoFilePage } from "@/service"
import { objectUrl, type ImageAttachment } from "@/lib/attachments"
import { cn } from "cn"

export interface PhotoProps {
  attachment: ImageAttachment
  fit: "cover" | "contain"
  className?: string
}

/** Fills its parent: a blurred preview first, then the photo over it */
export function Photo({ attachment, fit, className }: PhotoProps) {
  const { id, type, name, image } = attachment
  const [page] = useDocument<ZernoFilePage>(attachment.page, {
    suspense: false,
  })
  const chunks = page && readFile(page, attachment)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isBroken, setIsBroken] = useState(false)
  const preview = useMemo(
    () => objectUrl(`${id}-preview`, [image.preview], "image/webp"),
    [id, image.preview]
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
          src={objectUrl(id, chunks, type)}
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
