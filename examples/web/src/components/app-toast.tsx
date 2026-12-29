import { Undo2Icon, UploadIcon, XIcon } from "lucide-react"
import { toast } from "sonner"

import { AppItem, type AppItemAction } from "@/components/app-item"
import { Button } from "@/components/ui/button"

/** How long a toast stays, for the line in it that runs out */
export function staysFor(ms: number) {
  return {
    duration: ms,
    style: { "--toast-time": `${ms}ms` } as React.CSSProperties,
  }
}

// MARK: showAppToast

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

// MARK: showUndoToast

// Longer than the others, or it is gone before you notice the mistake
const UNDO_MS = 8000

export interface UndoToast {
  title: string
  description?: string
  onUndo: () => void
}

export function showUndoToast({ title, description, onUndo }: UndoToast) {
  const id = toast(title, {
    ...staysFor(UNDO_MS),
    description,
    action: (
      <Button
        variant="ghost"
        size="icon"
        className="-my-2 -mr-2 ml-auto shrink-0"
        aria-label="Undo"
        title="Undo"
        onClick={() => {
          toast.dismiss(id)
          onUndo()
        }}
      >
        <Undo2Icon />
      </Button>
    ),
  })
}

// MARK: showUploadToast

export interface UploadToast {
  id: string
  title: string
  /** From 0 to 1 */
  part: number
  onCancel?: () => void
}

/** Stays until dismissed, its line fills from left to right */
export function showUploadToast({ id, title, part, onCancel }: UploadToast) {
  const percent = Math.floor(part * 100)
  toast.loading(title, {
    id,
    icon: (
      <UploadIcon
        role="progressbar"
        aria-label="Sent"
        aria-valuenow={percent}
        className="size-4"
      />
    ),
    style: { "--toast-part": `${percent}%` } as React.CSSProperties,
    action: onCancel && (
      <Button
        variant="ghost"
        size="icon"
        className="-my-2 -mr-2 ml-auto shrink-0"
        aria-label="Cancel sending"
        title="Cancel"
        onClick={onCancel}
      >
        <XIcon />
      </Button>
    ),
  })
}
