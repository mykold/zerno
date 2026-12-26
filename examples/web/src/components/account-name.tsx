import { useState, type CSSProperties } from "react"

import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  AccountAvatar,
  type AccountAvatarProps,
} from "@/components/account-avatar"
import { Profile } from "@/components/profile"
import { EmojiText } from "@/components/emoji"
import { useAppContext } from "@/app-context"
import { openSettings } from "@/hooks/navigation"
import { useNames } from "@/hooks/accounts"
import { cn } from "cn"

export interface AccountLinkProps {
  id: string
  className?: string
  style?: CSSProperties
}

/** Opens the profile of `id` */
export function AccountLink({ id, className, style }: AccountLinkProps) {
  return (
    <ProfileDialog id={id}>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <button
              type="button"
              className={cn(
                "cursor-pointer truncate hover:underline",
                className
              )}
              style={style}
            >
              <AccountName id={id} />
            </button>
          </DialogTrigger>
        </TooltipTrigger>
        <AccountIdTooltip id={id} />
      </Tooltip>
    </ProfileDialog>
  )
}

export function AccountAvatarLink(props: AccountAvatarProps) {
  return (
    <ProfileDialog id={props.id}>
      <DialogTrigger asChild>
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          className="shrink-0 cursor-pointer self-start rounded-full"
        >
          <AccountAvatar {...props} />
        </button>
      </DialogTrigger>
    </ProfileDialog>
  )
}

function ProfileDialog({
  id,
  children,
}: {
  id: string
  children: React.ReactNode
}) {
  const { account } = useAppContext()
  const [isOpen, setIsOpen] = useState(false)

  // Yours is the one you can edit
  const onOpenChange = (open: boolean) => {
    if (id === account) openSettings("profile")
    else setIsOpen(open)
  }

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      {children}
      <ProfileContent id={id} />
    </Dialog>
  )
}

/** What a dialog with a profile shows */
export function ProfileContent({ id }: { id: string }) {
  return (
    <DialogContent
      className="sm:max-w-sm"
      // Opening a profile is not a wish to rename the person
      onOpenAutoFocus={(e) => {
        e.preventDefault()
        ;(e.currentTarget as HTMLElement).focus()
      }}
      onEscapeKeyDown={(e) => {
        // Escape in an inline editor cancels the edit, not the dialog
        if ((e.target as Element).closest("[data-inline-editor]")) {
          e.preventDefault()
        }
      }}
    >
      <Profile id={id} />
    </DialogContent>
  )
}

/** See {@link useNames} */
export function AccountName({ id }: { id: string }) {
  const nameOf = useNames()
  return <EmojiText text={nameOf(id)} />
}

export function AccountIdTooltip({ id }: { id: string }) {
  return (
    <TooltipContent
      side="top"
      className="max-w-125 text-center font-mono text-xs break-all select-all"
    >
      {id}
    </TooltipContent>
  )
}
