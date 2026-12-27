import { useState } from "react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog"
import { fileUrl } from "@/lib/file-url"
import type { ZernoUnsentFile } from "@/service"
import { cn } from "cn"

export interface NewStickerDialogProps {
  /** Open while there is one */
  file: ZernoUnsentFile | undefined
  onClose: () => void
}

/** How the picture looks in both themes, before it is added */
export function NewStickerDialog({ file, onClose }: NewStickerDialogProps) {
  const { service, workspace } = useAppContext()
  const [isAdding, setIsAdding] = useState(false)

  const add = async () => {
    setIsAdding(true)
    try {
      await service.stickers.keep({ workspace, file: file! })
      onClose()
    } catch (e) {
      toast.error("Could not add the sticker", {
        description: (e as Error).message,
      })
    }
    setIsAdding(false)
  }

  return (
    <Dialog open={!!file} onOpenChange={(open) => !open && onClose()}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-sm">
        <DialogTitle>New sticker</DialogTitle>
        {file && (
          <div className="grid grid-cols-2 gap-2">
            {["light", "dark"].map((theme) => (
              <div
                key={theme}
                className={cn(
                  "aspect-square rounded-xl border bg-white p-3",
                  theme === "dark" && "bg-neutral-900"
                )}
              >
                <img
                  src={fileUrl(file.id, [file.bytes], file.type)}
                  alt={`On a ${theme} background`}
                  className="size-full object-contain"
                />
              </div>
            ))}
          </div>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button autoFocus disabled={isAdding} onClick={add}>
            Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
