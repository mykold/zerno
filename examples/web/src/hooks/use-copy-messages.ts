import { useCallback } from "react"
import { toast } from "sonner"

import { useNames } from "@/hooks/use-profiles"
import { messagesToText } from "@/lib/messages-to-text"
import type { ZernoMessage } from "@/service"

export function useCopyMessages() {
  const nameOf = useNames()
  return useCallback(
    async (messages: ZernoMessage[]) => {
      try {
        await navigator.clipboard.writeText(messagesToText(messages, nameOf))
      } catch (e) {
        const message = (e as Error).message
        toast.error("Could not copy", { description: message })
        return
      }
      if (messages.length === 1) toast.success("Message copied")
      else toast.success(`${messages.length} messages copied`)
    },
    [nameOf]
  )
}
