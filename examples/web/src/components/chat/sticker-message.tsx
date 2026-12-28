import { useState } from "react"

import { ActionIcon } from "@/components/action-sheet"
import { Sticker } from "@/components/stickers/sticker"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useFile } from "@/hooks/files"
import type { ZernoStickerFile } from "@/service"
import { stickerAction } from "./actions"
import { useChat } from "./chat-provider"

export function StickerMessage({ file }: { file: ZernoStickerFile }) {
  const chat = useChat()
  const [open, setOpen] = useState(false)
  const [state, request] = useFile(file)
  const isWaiting = state.status === "waiting"
  const action = stickerAction(chat, file)

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={isWaiting ? "Load sticker" : "Sticker"}
          // Opens with a click: a finger may be going to hold or swipe it
          onPointerDown={(e) => e.preventDefault()}
          onClick={isWaiting ? request : () => setOpen(true)}
          className="size-40 cursor-pointer rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring max-md:size-34"
        >
          <Sticker file={file} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-auto">
        <DropdownMenuItem onSelect={action.onSelect}>
          <ActionIcon action={action} />
          {action.label}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
