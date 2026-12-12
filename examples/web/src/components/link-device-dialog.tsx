import { useState } from "react"
import { toast } from "sonner"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { useAppContext } from "@/app-context"
import { useLinkedCode } from "@/hooks/use-linked-code"

// Opened from a device link, so it asks first: the link may come from anyone
export function LinkDeviceDialog() {
  const { workspace, service } = useAppContext()
  const [code, forget] = useLinkedCode()
  const [isLinking, setIsLinking] = useState(false)

  const link = async () => {
    if (!code) return
    setIsLinking(true)
    try {
      await service.workspaces.linkDevice({ workspace, code })
      toast.success("Device linked")
    } catch (e) {
      toast.error("Could not link device", {
        description: (e as Error).message,
      })
    }
    setIsLinking(false)
    forget()
  }

  return (
    <Dialog
      open={code !== undefined}
      onOpenChange={(open) => !open && forget()}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Link a device?</DialogTitle>
          <DialogDescription>
            It gets full access to your account. Link only your own devices.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={forget} disabled={isLinking}>
            Cancel
          </Button>
          <Button onClick={link} disabled={isLinking}>
            Link
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
