import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { requestStorageDeletion } from "@/delete-data"

export interface DeleteDataDialogProps {
  /** What stays, and where */
  details?: React.ReactNode
  children: React.ReactNode
}

export function DeleteDataDialog({ details, children }: DeleteDataDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete all data from this device?</DialogTitle>
          <DialogDescription>
            Messages, files and keys on this device are gone for good.
          </DialogDescription>
        </DialogHeader>
        {details}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant="destructive" onClick={requestStorageDeletion}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
