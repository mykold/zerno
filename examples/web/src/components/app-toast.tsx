import { XIcon } from "lucide-react"
import { toast } from "sonner"

import { AppItem, type AppItemAction } from "@/components/app-item"
import { Button } from "@/components/ui/button"

export interface AppToast {
  id: string
  title: string
  description: React.ReactNode
  action?: AppItemAction
  onClose?: () => void
}

/** Stays until closed, and every app toast looks the same */
export function showAppToast({
  id,
  title,
  description,
  action,
  onClose,
}: AppToast) {
  const close = () => {
    onClose?.()
    toast.dismiss(id)
  }

  toast.custom(
    () => (
      <AppItem
        title={title}
        description={description}
        action={action}
        variant="outline"
        className="w-full bg-popover text-popover-foreground shadow-lg"
      >
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Close"
          onClick={close}
        >
          <XIcon />
        </Button>
      </AppItem>
    ),
    { id, duration: Infinity }
  )
}
