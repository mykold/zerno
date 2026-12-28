import { useEffect } from "react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useChannelContents } from "./channels"

// MARK: useReturnFiles

/** Brings back large files that others ask for, while the app is open */
export function useReturnFiles() {
  const { service, workspace } = useAppContext()
  const { largeFiles } = service
  // With the one for what you save, your other devices ask there
  const channelUrls = useDocSelector(workspace, (d) => d.channelUrls)
  const contents = useChannelContents(channelUrls)

  useEffect(() => {
    for (const { wanted } of contents.values()) {
      largeFiles.returnWanted(wanted).catch(console.error)
    }
  }, [largeFiles, contents])
}
