import { useMemo } from "react"
import { useDocSelector, useDocuments, type Group } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

/** Account codes of everyone in your channels, by account id */
export function useAddressBook(): Map<string, string /* Account code */> {
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })

  const groupUrls = useMemo(
    () => [...channels.values()].map((channel) => channel.groupUrl),
    [channels]
  )
  const [groups] = useDocuments<Group>(groupUrls, { suspense: false })

  return useMemo(() => {
    const codes = new Map<string, string>()
    for (const group of groups.values()) {
      for (const [id, member] of Object.entries(group.members)) {
        if ("account" in member) codes.set(id, member.account)
      }
    }
    return codes
  }, [groups])
}
