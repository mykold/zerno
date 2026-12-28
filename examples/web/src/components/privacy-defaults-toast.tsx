import { useEffect } from "react"
import { toast } from "sonner"

import { staysFor } from "@/components/app-toast"
import { openSettings } from "@/hooks/navigation"
import { useIsMobile } from "@/hooks/use-mobile"

/** For someone who skipped choosing what others see of them */
export function PrivacyDefaultsToast() {
  const isMobile = useIsMobile()

  useEffect(() => {
    toast.info("People in your channels see when you're online and typing", {
      id: "privacy-defaults",
      ...staysFor(15_000),
      // At the top it would cover the buttons for the first channel
      position: isMobile ? "bottom-center" : "top-right",
      action: { label: "Settings", onClick: () => openSettings("privacy") },
    })
  }, [isMobile])

  return null
}
