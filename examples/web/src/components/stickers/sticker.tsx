import { useState } from "react"
import { ArrowDownIcon, ImageOffIcon } from "lucide-react"

import { useFile } from "@/hooks/files"
import { fileUrl } from "@/lib/file-url"
import type { ZernoStickerFile } from "@/service"

/** Fills its parent */
export function Sticker({ file }: { file: ZernoStickerFile }) {
  const [state] = useFile(file)
  const [isBroken, setIsBroken] = useState(false)

  if (state.status !== "loaded" || isBroken) {
    return (
      <span className="grid size-full place-items-center rounded-xl bg-muted text-muted-foreground">
        {isBroken && <ImageOffIcon className="size-5" />}
        {state.status === "waiting" && <ArrowDownIcon className="size-5" />}
      </span>
    )
  }
  return (
    <img
      src={fileUrl(file.id, state.chunks, file.type)}
      alt=""
      draggable={false}
      onError={() => setIsBroken(true)}
      className="size-full object-contain"
    />
  )
}
