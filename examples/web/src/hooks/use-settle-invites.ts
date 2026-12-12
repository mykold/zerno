import { useEffect, useRef, useState } from "react"
import { useDocSelector, useKeyhiveVersion, useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { openedInvite } from "@/lib/invite-link"
import type { ZernoChannel } from "@/service"

/**
 * Settles the invites this account created while the app is open: revokes
 * the used and expired ones
 */
export function useSettleInvites() {
  const zerno = useZerno()
  const { workspace, service } = useAppContext()
  const links = useDocSelector(workspace, (d) => d.invites)
  const version = useKeyhiveVersion()
  const [now, setNow] = useState(Date.now)
  // One run at a time, or two of them revoke the same invite
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    const invites = []
    for (const link of Object.values(links ?? {})) {
      invites.push(openedInvite(new URL(link).hash)!)
    }
    const channels = new Set(invites.map((invite) => invite.channel))

    queue.current = queue.current
      .then(async () => {
        for (const url of channels) {
          const channel = await zerno.documents.find<ZernoChannel>(url)
          await service.workspaces.settleInvites({ workspace, channel })
        }
      })
      .catch((e) => console.error("Could not settle invites", e))

    let next = Infinity
    for (const invite of invites) {
      if (invite.expires && invite.expires < next) next = invite.expires
    }
    if (next === Infinity) return
    const timer = setTimeout(() => setNow(Date.now()), next - Date.now())
    return () => clearTimeout(timer)
  }, [zerno, service, workspace, links, version, now])
}
