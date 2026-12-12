import { useEffect } from "react"
import { toast } from "sonner"

import { showAppToast } from "@/components/app-toast"
import { InstallSteps } from "@/components/install-item"
import { useInstall } from "@/hooks/use-install"
import { detectDevice } from "@/lib/device"

const DISMISSED_KEY = "zerno-web.install-dismissed"

/** Offers to install the app once on a phone or tablet */
export function useInstallToast() {
  const install = useInstall()

  useEffect(() => {
    if (!install) return
    if (detectDevice().kind === "desktop") return
    if (localStorage.getItem(DISMISSED_KEY)) return

    const dismiss = () => localStorage.setItem(DISMISSED_KEY, "1")

    let action
    if (install.kind === "prompt") {
      action = {
        label: "Install",
        onClick: async () => {
          dismiss()
          toast.dismiss("install")
          await install.install()
        },
      }
    }

    showAppToast({
      id: "install",
      title: "Install zerno-web",
      description: <InstallSteps install={install} />,
      action,
      onClose: dismiss,
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [install?.kind])
}
