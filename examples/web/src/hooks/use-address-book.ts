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
export function useAddressBook(): string[] {
  const zerno = useZerno()
  const version = useKeyhiveVersion()
  const { workspace } = useAppContext()
  const channelUrls = useDocSelector(workspace, (d) => d.channels)
  const [channels] = useDocuments<ZernoChannel>(channelUrls, {
    suspense: false,
  })
  const [ids, setIds] = useState<string[]>([])

  const groups = useMemo(
    () => [...new Set([...channels.values()].map((channel) => channel.group))],
    [channels]
  )

  useEffect(() => {
    let isMounted = true
    const collect = async () => {
      const ids = new Set<string>()
      for (const group of groups) {
        for (const member of await zerno.groups.members(group)) {
          ids.add(toHex(member.id.toBytes()))
        }
      }
      if (isMounted) setIds([...ids])
    }
    collect().catch(console.error)
    return () => {
      isMounted = false
    }
  }, [zerno, groups, version])

  return ids
}
