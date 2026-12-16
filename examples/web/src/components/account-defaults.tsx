import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { SettingsDialog } from "@/components/sidebar/settings-dialog"
import { useRelayConnected } from "@/hooks/use-relay-connected"

// Another device may have done it already, its changes come first
const SYNC_MS = 10_000

/**
 * Tells about the privacy defaults someone did not choose: they skipped the
 * step, or their account is older than it and gets them here
 */
export function AccountDefaults({ hasSkipped }: { hasSkipped: boolean }) {
  const { workspace, service } = useAppContext()
  const hasProfile = useDocSelector(workspace, (d) => Boolean(d.profile))
  const isConnected = useRelayConnected()
  const [isTold, setIsTold] = useState(hasSkipped)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)

  useEffect(() => {
    if (hasProfile || !isConnected) return
    const timer = setTimeout(() => {
      service.workspaces
        .addDefaults(workspace)
        .then(() => setIsTold(true))
        .catch((e) => console.error("Could not add the defaults", e))
    }, SYNC_MS)
    return () => clearTimeout(timer)
  }, [service, workspace, hasProfile, isConnected])

  useEffect(() => {
    if (!isTold) return
    toast.info("People in your channels see when you're online and typing", {
      id: "privacy-defaults",
      duration: 15_000,
      action: { label: "Settings", onClick: () => setIsSettingsOpen(true) },
    })
  }, [isTold])

  return (
    <SettingsDialog
      open={isSettingsOpen}
      onOpenChange={setIsSettingsOpen}
      showsPrivacy
    />
  )
}
