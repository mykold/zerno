import { useRef } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"

export interface MessageToDelete {
  id: string
  listUrl: AutomergeUrl
}

export interface DeleteMessageDialogProps {
  /** Open while there is one */
  message: MessageToDelete | undefined
  onClose: () => void
}

export function DeleteMessageDialog({
  message,
  onClose,
}: DeleteMessageDialogProps) {
  const { service } = useAppContext()
  const deleteButtonRef = useRef<HTMLButtonElement>(null)

  const handleDelete = async () => {
    try {
      await service.messages.delete(message!)
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not delete message", { description })
    }
  }

  return (
    <Dialog open={!!message} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        // Not autoFocus: opened from the context menu, the menu still holds
        // the focus while the dialog mounts
        onOpenAutoFocus={(e) => {
          e.preventDefault()
          deleteButtonRef.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>Delete message?</DialogTitle>
          <DialogDescription>
            It disappears for everyone in the channel.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <DialogClose asChild>
            <Button
              ref={deleteButtonRef}
              variant="destructive"
              onClick={handleDelete}
            >
              Delete
            </Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
