import { useEffect } from "react"
import { XIcon } from "lucide-react"
import { toast } from "sonner"

import { InstallItem } from "@/components/install-item"
import { Button } from "@/components/ui/button"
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

    const dismiss = () => {
      localStorage.setItem(DISMISSED_KEY, "1")
      toast.dismiss("install")
    }

    let content = install
    if (install.kind === "prompt") {
      content = {
        kind: "prompt",
        install: async () => {
          dismiss()
          await install.install()
        },
      }
    }

    toast.custom(
      () => (
        <InstallItem
          install={content}
          variant="outline"
          className="w-full bg-popover text-popover-foreground shadow-lg"
        >
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Close"
            onClick={dismiss}
          >
            <XIcon />
          </Button>
        </InstallItem>
      ),
      { id: "install", duration: Infinity }
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [install?.kind])
}
