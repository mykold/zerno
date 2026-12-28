import { lazy, Suspense, useState } from "react"

import { Button } from "@/components/ui/button"
import { ErrorBoundary } from "@/components/error-boundary"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

const EmojiPicker = lazy(() => import("./emoji-picker"))

function EmojiPickerError() {
  return (
    <div className="flex h-84 w-72 flex-col items-center justify-center gap-3 text-sm text-muted-foreground">
      Emoji could not load
      <Button variant="outline" size="sm" onClick={() => location.reload()}>
        Reload
      </Button>
    </div>
  )
}

export interface EmojiPopoverProps {
  children: React.ReactNode
  onPick: (emoji: string) => void
  closeOnPick: boolean
  /** A second tab with stickers, where they can be picked */
  stickers?: (close: () => void) => React.ReactNode
  onCloseAutoFocus?: (e: Event) => void
  /** Over a dialog, which would not let it scroll */
  isModal?: boolean
}

export function EmojiPopover({
  children,
  onPick,
  closeOnPick,
  stickers,
  onCloseAutoFocus,
  isModal,
}: EmojiPopoverProps) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState("emoji")
  const pick = (emoji: string) => {
    onPick(emoji)
    if (closeOnPick) setOpen(false)
  }

  const emojiPicker = (
    // The browser keeps a failed import until the page reloads
    <ErrorBoundary fallback={() => <EmojiPickerError />}>
      <Suspense fallback={<div className="h-84 w-72" />}>
        <EmojiPicker onPick={pick} />
      </Suspense>
    </ErrorBoundary>
  )

  return (
    <Popover open={open} onOpenChange={setOpen} modal={isModal}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent
        side="top"
        onCloseAutoFocus={onCloseAutoFocus}
        // Scaling re-rasterizes every emoji glyph on each frame
        className="w-auto p-2 data-[side=top]:slide-in-from-bottom-0 data-open:zoom-in-100 data-closed:zoom-out-100"
      >
        {stickers ? (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full">
              <TabsTrigger value="emoji">Emoji</TabsTrigger>
              <TabsTrigger value="stickers">Stickers</TabsTrigger>
            </TabsList>
            <TabsContent value="emoji">{emojiPicker}</TabsContent>
            <TabsContent value="stickers">
              {stickers(() => setOpen(false))}
            </TabsContent>
          </Tabs>
        ) : (
          emojiPicker
        )}
      </PopoverContent>
    </Popover>
  )
}
