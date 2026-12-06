import type { CSSProperties } from "react"

import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { IdentityAvatar } from "@/components/identity-avatar"
import { Profile } from "@/components/profile"
import { EmojiText } from "@/components/emoji"
import { useContact } from "@/hooks/use-contact"
import { cn } from "cn"
import { shrinkIdentifier } from "@/utilities"

export interface IdentifierProps {
  id: string
  className?: string
  style?: CSSProperties
}

/** Opens the profile of `id` */
export function Identifier({ id, className, style }: IdentifierProps) {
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
              <ContactLabel id={id} />
            </button>
          </DialogTrigger>
        </TooltipTrigger>
        <FullIdentifier id={id} />
      </Tooltip>
    </ProfileDialog>
  )
}

/** The avatar of `id`, opens its profile like {@link Identifier} */
export function IdentifierAvatar({ id, className }: IdentifierProps) {
  return (
    <ProfileDialog id={id}>
      <DialogTrigger asChild>
        {/* The name next to it is the keyboard way in */}
        <button
          type="button"
          tabIndex={-1}
          aria-hidden
          className="shrink-0 cursor-pointer self-start rounded-full"
        >
          <IdentityAvatar id={id} className={className} />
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
  return (
    <Dialog>
      {children}
      <DialogContent className="sm:max-w-sm">
        <Profile id={id} />
      </DialogContent>
    </Dialog>
  )
}

/** The name you gave `id`, or its short form */
export function ContactLabel({ id }: { id: string }) {
  const contact = useContact(id)
  return <EmojiText text={contact?.name ?? shrinkIdentifier(id)} />
}

export function FullIdentifier({ id }: { id: string }) {
  return (
    <TooltipContent
      side="top"
      className="max-w-125 text-center font-mono text-xs break-all select-all"
    >
      {id}
    </TooltipContent>
  )
}
