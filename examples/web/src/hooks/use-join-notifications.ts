import { useEffect, useRef } from "react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import { useDocSelector, useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useNames } from "@/hooks/use-profiles"
import type { ZernoChannel } from "@/service"

function joinedThrough(channel: ZernoChannel, creator: string): Set<string> {
  const ids = new Set<string>()
  for (const [id, invite] of Object.entries(channel.invites ?? {})) {
    if (invite.creator === creator && invite.joined) ids.add(id)
  }
  return ids
}

/**
 * Tells every device of this account who joined through its invites, from
 * the channel documents, so it does not matter which device settled them
 */
export function useJoinNotifications() {
  const zerno = useZerno()
  const { workspace, account } = useAppContext()
  // A string, so typing a draft does not watch the channels again
  const urls = useDocSelector(workspace, (d) => d.channels.join(" "))
  const nameOf = useNames()
  const nameOfRef = useRef(nameOf)
  useEffect(() => {
    nameOfRef.current = nameOf
  }, [nameOf])

  useEffect(() => {
    let isMounted = true
    const stops: (() => void)[] = []

    for (const url of urls.split(" ").filter(Boolean)) {
      zerno.documents
        .find<ZernoChannel>(url as AutomergeUrl)
        .then((channel) => {
          if (!isMounted) return
          let seen = joinedThrough(channel.fullDoc(), account)
          const onChange = () => {
            const doc = channel.fullDoc()
            const joined = joinedThrough(doc, account)
            for (const id of joined) {
              if (seen.has(id)) continue
              const member = doc.invites![id]!.joined!
              notify(`${nameOfRef.current(member)} joined #${doc.name}`)
            }
            seen = joined
          }
          channel.on("change", onChange)
          stops.push(() => channel.off("change", onChange))
        })
        .catch((e) => console.error("Could not watch invites", e))
    }

    return () => {
      isMounted = false
      for (const stop of stops) stop()
    }
  }, [zerno, workspace, account, urls])
}

function notify(text: string) {
  // iOS Safari has no Notification outside an installed app
  if (
    document.hidden &&
    "Notification" in window &&
    Notification.permission === "granted"
  ) {
    new Notification(text)
    return
  }
  toast.success(text)
}
