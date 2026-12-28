import type { AutomergeUrl } from "@automerge/automerge-repo"

import { useAppContext } from "@/app-context"
import { DEVICE_LOOKS } from "@/components/device-looks"
import { EmojiText } from "@/components/emoji"
import { useDeviceKinds, useNames } from "@/hooks/accounts"
import type { ZernoMessage } from "@/service"
import { cn } from "cn"

export interface WrittenOnProps {
  message: ZernoMessage
  listUrl: AutomergeUrl | undefined
  className?: string
}

/** The last line of the menu, nothing if the author does not show it */
export function WrittenOn({ message, listUrl, className }: WrittenOnProps) {
  const { account, service } = useAppContext()
  const nameOf = useNames()
  const kinds = useDeviceKinds()
  const device = listUrl && service.messages.device(listUrl)
  const kind = device && kinds[device]
  if (!kind) return null

  const { label, icon: Icon } = DEVICE_LOOKS[kind]
  let whose = "your"
  if (message.author !== account) whose = `${nameOf(message.author)}'s`
  return (
    <p
      className={cn(
        "mt-1 flex items-center gap-2 border-t px-1.5 pt-1.5 pb-0.5 text-xs text-muted-foreground",
        className
      )}
    >
      <Icon className="size-3.5 shrink-0" strokeWidth={1.5} />
      <span className="max-w-56 truncate">
        Written on <EmojiText text={whose} /> {label.toLowerCase()}
      </span>
    </p>
  )
}
