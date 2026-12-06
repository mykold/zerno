import { lazy, Suspense, useState } from "react"

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"

const EmojiPicker = lazy(() => import("./emoji-picker"))

export interface EmojiPopoverProps {
  children: React.ReactNode
  onPick: (emoji: string) => void
  closeOnPick: boolean
  onCloseAutoFocus?: (e: Event) => void
}

export function EmojiPopover({
  children,
  onPick,
  closeOnPick,
  onCloseAutoFocus,
}: EmojiPopoverProps) {
  const [open, setOpen] = useState(false)
  const pick = (emoji: string) => {
    onPick(emoji)
    if (closeOnPick) setOpen(false)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="top"
        onCloseAutoFocus={onCloseAutoFocus}
        // Scaling re-rasterizes every emoji glyph on each frame
        className="w-auto p-2 data-[side=top]:slide-in-from-bottom-0 data-open:zoom-in-100 data-closed:zoom-out-100"
      >
        <Suspense fallback={<div className="h-84 w-72" />}>
          <EmojiPicker onPick={pick} />
        </Suspense>
      </PopoverContent>
    </Popover>
  )
}
