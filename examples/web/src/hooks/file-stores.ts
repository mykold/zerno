import { useEffect, useMemo, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useDocument } from "zerno-react"

import { allowStore, storeName } from "@/lib/file-stores"
import { fileStoresOf, type ZernoChannel } from "@/service"
import { onSettingsChange, settings } from "@/settings"

/** What admins added to the channel, also what this device does not use */
export function useFileStores(channelUrl: AutomergeUrl): string[] {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  return useMemo(() => (channel ? fileStoresOf(channel) : []), [channel])
}

/** Your answers, a store without one is not used */
export function useAllowedStores(): Record<string /* URL */, boolean> {
  return useSyncExternalStore(onSettingsChange, () => settings.fileStores)
}

/** Asks once about each store of the channel that is open */
export function useAskAboutStores(channelUrl: AutomergeUrl) {
  const urls = useFileStores(channelUrl)
  const answers = useAllowedStores()
  const next = urls.find((url) => answers[url] === undefined)

  useEffect(() => {
    if (!next) return
    const id = toast(`Use ${storeName(next)} for large files?`, {
      description:
        "An admin added this store to the channel. It would see the network address of your device, not what is in the files.",
      duration: Infinity,
      action: { label: "Use", onClick: () => allowStore(next, true) },
      cancel: { label: "No", onClick: () => allowStore(next, false) },
    })
    return () => {
      toast.dismiss(id)
    }
  }, [next])
}
