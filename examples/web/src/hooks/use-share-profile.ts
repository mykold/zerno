import { useEffect, useMemo, useRef } from "react"
import { Power } from "zerno-core"
import {
  useDocHandles,
  useDocSelector,
  useKeyhiveVersion,
  useZerno,
} from "zerno-react"

import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

/**
 * Keeps your profile with the people in your channels while the app is open:
 * adds it to the channels that do not have it, and moves your online signal
 * once someone is gone from all of them
 */
export function useShareProfile() {
  const zerno = useZerno()
  const { workspace, account, service } = useAppContext()
  const version = useKeyhiveVersion()
  const profile = useDocSelector(workspace, (d) => d.profile)
  const urls = useDocSelector(workspace, (d) => d.channels)
  const handles = useDocHandles<ZernoChannel>(urls, { suspense: false })
  const channels = useMemo(
    () => [...handles.values()].filter((handle) => handle !== undefined),
    [handles]
  )
  // One run at a time, or two of them add the profile twice
  const queue = useRef(Promise.resolve())

  useEffect(() => {
    if (!profile) return
    queue.current = queue.current
      .then(async () => {
        for (const channel of channels) {
          if (channel.fullDoc().profiles?.[account] === profile) continue
          // Everyone else finds the profile through the channel document
          const canEdit = await zerno.power.hasAtLeast({
            id: channel.url,
            member: account,
            power: Power.edit(),
          })
          if (canEdit) await service.profiles.share({ workspace, channel })
        }
        await service.profiles.settleAudience({
          workspace,
          groups: channels.map((channel) => channel.fullDoc().group),
        })
      })
      .catch((e) => console.error("Could not share your profile", e))
  }, [zerno, service, workspace, account, profile, channels, version])
}
