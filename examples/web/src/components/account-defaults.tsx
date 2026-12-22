import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { openSettings } from "@/hooks/navigation"

/**
 * Tells about the privacy defaults someone did not choose: they skipped the
 * step, or their account is older than it and gets them now
 */
export function AccountDefaults({ hasSkipped }: { hasSkipped: boolean }) {
  const { workspace } = useAppContext()
  const hasProfile = useDocSelector(workspace, (d) => Boolean(d.profile))
  const [hadProfile] = useState(hasProfile)
  const isTold = hasSkipped || (hasProfile && !hadProfile)

  useEffect(() => {
    if (!isTold) return
    toast.info("People in your channels see when you're online and typing", {
      id: "privacy-defaults",
      duration: 15_000,
      action: { label: "Settings", onClick: () => openSettings("privacy") },
    })
  }, [isTold])

  return null
}
