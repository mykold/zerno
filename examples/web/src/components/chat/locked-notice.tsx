import { useCallback, useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { LockIcon, XIcon } from "lucide-react"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { EmojiText } from "@/components/emoji"
import { useAppContext } from "@/app-context"
import { useDeviceOwners, useNames } from "@/hooks/accounts"
import { useVisible } from "@/hooks/browser"
import { useLockedDevices } from "@/hooks/messages"

const SEEN_KEY = "zerno-web.locked-seen"
const SHOWN_MS = 10_000

type Seen = Record<AutomergeUrl /* ZernoChannel */, string[] /* Device ids */>

function readSeen(): Seen {
  return JSON.parse(localStorage.getItem(SEEN_KEY) ?? "{}")
}

export interface LockedNoticeProps {
  channelUrl: AutomergeUrl
  unopened: Record<string /* Device id */, AutomergeUrl>
}

/** Whose messages have no keys yet. Told once: their author may never return */
export function LockedNotice({ channelUrl, unopened }: LockedNoticeProps) {
  const { account } = useAppContext()
  const owners = useDeviceOwners()
  const nameOf = useNames()
  const isPageVisible = useVisible()
  const locked = useLockedDevices(unopened)
  const [seen, setSeen] = useState(() => readSeen()[channelUrl] ?? [])
  const isShown = locked.some((device) => !seen.includes(device))

  const close = useCallback(() => {
    const next = { ...readSeen(), [channelUrl]: locked }
    localStorage.setItem(SEEN_KEY, JSON.stringify(next))
    setSeen(locked)
  }, [channelUrl, locked])

  useEffect(() => {
    if (!isShown || !isPageVisible) return
    const timer = setTimeout(close, SHOWN_MS)
    return () => clearTimeout(timer)
  }, [isShown, isPageVisible, close])

  if (!isShown) return null

  const names = new Set<string>()
  for (const device of locked) {
    const owner = owners.get(device)
    if (owner === account) names.add("your other device")
    else names.add(owner ? nameOf(owner) : "someone")
  }
  const from = [...names].join(", ")

  return (
    <div className="pointer-events-none absolute inset-x-0 top-3 z-10 flex animate-in justify-center px-3 duration-300 fade-in">
      <Badge
        role="status"
        variant="outline"
        className="pointer-events-auto h-auto shrink gap-1.5 rounded-2xl bg-background py-1 pr-1 pl-3 text-xs font-normal whitespace-normal shadow-xs"
      >
        <LockIcon className="shrink-0 text-muted-foreground" />
        <span>
          <EmojiText text={`Some messages from ${from} are still encrypted.`} />{" "}
          They open once the device that wrote them is online.
        </span>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Close"
          className="rounded-full"
          onClick={close}
        >
          <XIcon />
        </Button>
      </Badge>
    </div>
  )
}
