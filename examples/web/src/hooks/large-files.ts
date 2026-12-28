import { useEffect, useRef } from "react"
import { toast } from "sonner"
import { useDocHandles, useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import type { Decide, FileRequest, ZernoChannel } from "@/service"
import { settings } from "@/settings"
import { formatSize } from "@/utilities"
import { useDeviceOwners, useNames } from "./accounts"
import { useChannelContents } from "./channels"

const QUESTION_MS = 60_000
/** Whoever waits for a file keeps asking, you are asked only once */
const REMEMBER_MS = 60 * 60_000

const answers = new Map<string /* device and file */, Promise<boolean>>()

function askToGive(
  who: string,
  { title = "a file", size }: FileRequest
): Promise<boolean> {
  return new Promise((resolve) => {
    toast(`${who} asks for ${title}`, {
      description: `${formatSize(size)} would go from this device. The server does not have it.`,
      duration: QUESTION_MS,
      action: { label: "Send", onClick: () => resolve(true) },
      onDismiss: () => resolve(false),
      onAutoClose: () => resolve(false),
    })
  })
}

// MARK: useGiveFiles

/** Gives large files to others who ask for them, while the app is open */
export function useGiveFiles() {
  const { service, workspace, account } = useAppContext()
  const { largeFiles } = service
  // With the one for what you save, your other devices ask there
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const channels = useDocHandles<ZernoChannel>(channelUrls, { suspense: false })
  const contents = useChannelContents(channelUrls)
  const owners = useDeviceOwners()
  const nameOf = useNames()

  const decideRef = useRef<Decide>(async () => false)
  useEffect(() => {
    decideRef.current = async (request) => {
      const owner = owners.get(request.device)
      if (owner === account) return true
      if (!owner || settings.giveFiles === "never") return false
      if (settings.giveFiles === "always") return true

      const id = `${request.device} ${request.title} ${request.size}`
      let answer = answers.get(id)
      if (!answer) {
        answer = askToGive(nameOf(owner), request)
        answers.set(id, answer)
        setTimeout(() => answers.delete(id), REMEMBER_MS)
      }
      return await answer
    }
  }, [owners, account, nameOf])

  useEffect(() => {
    const stops: (() => void)[] = []
    for (const channel of channels.values()) {
      if (!channel) continue
      stops.push(largeFiles.give(channel, (r) => decideRef.current(r)))
    }
    return () => {
      for (const stop of stops) stop()
    }
  }, [largeFiles, channels])

  useEffect(() => {
    for (const { wanted } of contents.values()) {
      largeFiles
        .returnWanted(wanted, (r) => decideRef.current(r))
        .catch(console.error)
    }
  }, [largeFiles, contents])
}
