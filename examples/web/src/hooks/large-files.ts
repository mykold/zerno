import { useEffect } from "react"

import { useAppContext } from "@/app-context"
import { useChannelContents, useChannelUrls } from "./channels"

// MARK: useReturnFiles

/** Brings back large files that others ask for, while the app is open */
export function useReturnFiles() {
  const { largeFiles } = useAppContext().service
  const contents = useChannelContents(useChannelUrls())

  useEffect(() => {
    for (const { wanted } of contents.values()) {
      largeFiles.returnWanted(wanted).catch(console.error)
    }
  }, [largeFiles, contents])
}
