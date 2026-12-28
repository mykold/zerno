import { useRef, useState } from "react"
import { ImagePlusIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { Photo } from "@/components/chat/photo"
import { Button } from "@/components/ui/button"
import { fileUrl } from "@/lib/file-url"
import { prepareFile } from "@/lib/prepare-file"
import {
  isPhoto,
  MAX_FILE_SIZE,
  unsentSize,
  type ZernoFile,
  type ZernoUnsentFile,
} from "@/service"
import { formatSize } from "@/utilities"

/** One that is in the event already, or just picked */
export type EventPhoto = ZernoFile | ZernoUnsentFile

export interface PhotoFieldProps {
  photo: EventPhoto | undefined
  onChange: (photo: EventPhoto | undefined) => void
}

export function PhotoField({ photo, onChange }: PhotoFieldProps) {
  const [isPreparing, setIsPreparing] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const pick = async (original: File) => {
    setIsPreparing(true)
    try {
      const file = await prepareFile(original)
      if (!file.photo) throw new Error("It is not a photo that can be shown.")
      if (unsentSize(file) > MAX_FILE_SIZE) {
        throw new Error(`It is larger than ${formatSize(MAX_FILE_SIZE)}.`)
      }
      onChange(file)
    } catch (e) {
      toast.error(`Could not add ${original.name}`, {
        description: (e as Error).message,
      })
    }
    setIsPreparing(false)
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        aria-label="Photo of the event"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) pick(file)
          // Picking the same file again is a change too
          e.target.value = ""
        }}
      />
      {photo ? (
        <div className="relative aspect-video overflow-hidden rounded-lg">
          <PhotoPreview photo={photo} />
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            aria-label="Remove the photo"
            onClick={() => onChange(undefined)}
            className="absolute top-2 right-2 rounded-full shadow-sm"
          >
            <XIcon />
          </Button>
        </div>
      ) : (
        <Button
          type="button"
          variant="outline"
          disabled={isPreparing}
          onClick={() => inputRef.current!.click()}
          className="text-muted-foreground"
        >
          <ImagePlusIcon />
          {isPreparing ? "Adding photo" : "Add photo"}
        </Button>
      )}
    </>
  )
}

function PhotoPreview({ photo }: { photo: EventPhoto }) {
  if (!("bytes" in photo)) {
    return isPhoto(photo) && <Photo file={photo} fit="cover" />
  }
  return (
    <img
      src={fileUrl(photo.id, [photo.bytes], photo.type)}
      alt={photo.name}
      className="size-full object-cover"
    />
  )
}
