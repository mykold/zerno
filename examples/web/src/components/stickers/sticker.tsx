import { useEffect, useState } from "react"
import { ArrowDownIcon, ImageOffIcon } from "lucide-react"

import { useAppContext } from "@/app-context"
import { useFile } from "@/hooks/files"
import type { UnsentSticker } from "@/hooks/stickers"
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

/** One to pick, or already picked. Fills its parent */
export function UnsentPicture({ picture }: Pick<UnsentSticker, "picture">) {
  if (typeof picture !== "string") return <RequestedSticker file={picture} />
  return (
    <img
      src={picture}
      alt=""
      draggable={false}
      className="size-full object-contain"
    />
  )
}

function RequestedSticker({ file }: { file: ZernoStickerFile }) {
  const { files } = useAppContext().service
  // Its list is here already, the limit for loading has nothing to save
  useEffect(() => files.request(file), [files, file])
  return <Sticker file={file} />
}
