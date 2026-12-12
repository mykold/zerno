import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react"
import { toast } from "sonner"

import {
  forgetOpenedInvite,
  openedInvite,
  type InviteLink,
} from "@/lib/invite-link"

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

/** The invite of an opened invite link, until it is handled */
export function useInviteLink(): [InviteLink | undefined, () => void] {
  const hash = useSyncExternalStore(subscribe, () => location.hash)
  const opened = useMemo(() => {
    try {
      return { invite: openedInvite(hash) }
    } catch {
      return { isInvalid: true }
    }
  }, [hash])
  const forget = useCallback(() => {
    forgetOpenedInvite()
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }, [])

  useEffect(() => {
    if (!opened.isInvalid) return
    toast.error("Invalid invite link")
    forget()
  }, [opened, forget])

  return [opened.invite, forget]
}
