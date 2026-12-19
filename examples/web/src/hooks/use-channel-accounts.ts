import { useEffect, useMemo, useState } from "react"
import {
  toHex,
  useDocSelector,
  useDocuments,
  useKeyhiveVersion,
  useZerno,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

/** Account ids of everyone in your channels */
export function useChannelAccounts(): string[] {
  const zerno = useZerno()
  const version = useKeyhiveVersion()
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const [ids, setIds] = useState<string[]>([])

  // A string, so a change in a channel does not collect everyone again
  const groups = useMemo(() => {
    const groups = new Set<string>()
    for (const channel of channels.values()) groups.add(channel.group)
    return [...groups].join(" ")
  }, [channels])

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const ids = new Set<string>()
      for (const group of groups.split(" ").filter(Boolean)) {
        for (const member of await zerno.groups.members(group)) {
          ids.add(toHex(member.id.toBytes()))
        }
        if (!isMounted) return
      }
      setIds([...ids])
    }
    collect().catch(console.error)
    return () => {
      isMounted = false
    }
  }, [zerno, groups, version])

  return ids
}
