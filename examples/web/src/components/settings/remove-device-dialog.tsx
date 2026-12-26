import { toast } from "sonner"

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
import { useAppContext } from "@/app-context"
import type { OwnDevice } from "@/hooks/devices"

export interface RemoveDeviceDialogProps {
  /** `undefined` while the dialog is closed */
  device: OwnDevice | undefined
  /** Not when this device got into the account through it */
  isPossible: boolean
  onClose: () => void
}

export function RemoveDeviceDialog({
  device,
  isPossible,
  onClose,
}: RemoveDeviceDialogProps) {
  const { workspace, service } = useAppContext()

  const remove = async (id: string) => {
    onClose()
    try {
      await service.workspaces.unlinkDevice({ workspace, device: id })
      toast.success("Device removed")
    } catch (e) {
      toast.error("Could not remove device", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <Dialog open={!!device} onOpenChange={(open) => !open && onClose()}>
      {device && !isPossible && (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{device.name} cannot be removed here</DialogTitle>
            <DialogDescription>
              This device got into your account through it, so both would lose
              the account. Remove a device from the one that linked it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Close</Button>
            </DialogClose>
          </DialogFooter>
        </DialogContent>
      )}
      {device && isPossible && (
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {device.name}?</DialogTitle>
            <DialogDescription>
              It stops getting new messages. What it already has stays on it,
              and notes created on it stay open there.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => remove(device.id)}
              autoFocus
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      )}
    </Dialog>
  )
}
