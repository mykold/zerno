import { useCallback, useSyncExternalStore } from "react"

import { forgetLinkedCode, linkedCode } from "@/lib/device-link"

function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange)
  return () => window.removeEventListener("hashchange", onChange)
}

/** The device code of an opened device link, until it is handled */
export function useLinkedCode(): [string | undefined, () => void] {
  const code = useSyncExternalStore(subscribe, linkedCode)
  const forget = useCallback(() => {
    forgetLinkedCode()
    window.dispatchEvent(new HashChangeEvent("hashchange"))
  }, [])
  return [code, forget]
}
