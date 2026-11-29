import type { CSSProperties } from "react"
import { toast } from "sonner"

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { IdentityAvatar } from "@/components/identity-avatar"
import { cn } from "cn"
import { shrinkIdentifier } from "@/utilities"

export interface IdentifierProps {
  id: string
  className?: string
  style?: CSSProperties
}

export function Identifier({ id, className, style }: IdentifierProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className={cn("cursor-pointer truncate hover:underline", className)}
          style={style}
        >
          {shrinkIdentifier(id)}
        </button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader className="items-center text-center">
          <AvatarViewer id={id} />
          <DialogTitle>{shrinkIdentifier(id)}</DialogTitle>
          <DialogDescription>Click the identifier to copy it.</DialogDescription>
        </DialogHeader>
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(id)
            toast.success("Identifier copied to clipboard")
          }}
          className="cursor-pointer rounded-md bg-muted p-3 text-start font-mono text-xs break-all hover:bg-muted/70"
        >
          {id}
        </button>
      </DialogContent>
    </Dialog>
  )
}

function AvatarViewer({ id }: { id: string }) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label="Open avatar"
          className="cursor-zoom-in rounded-full"
        >
          <IdentityAvatar id={id} className="size-24" />
        </button>
      </DialogTrigger>
      <DialogContent className="w-auto max-w-none border-none bg-transparent p-0 shadow-none sm:max-w-none">
        <DialogTitle className="sr-only">Avatar</DialogTitle>
        <IdentityAvatar id={id} className="size-[min(80vw,80dvh)]" />
      </DialogContent>
    </Dialog>
  )
}
