import { toast } from "sonner"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"
import { OwnStatus } from "@/components/own-status"
import { PrivacySwitches } from "@/components/privacy-switches"
import { DEFAULT_PRIVACY, type ZernoPrivacy } from "@/service"

export function PrivacyTab() {
  const { workspace, service } = useAppContext()
  const privacy = useDocSelector(workspace, (d) => d.privacy) ?? DEFAULT_PRIVACY

  const save = async (privacy: ZernoPrivacy) => {
    try {
      await service.profiles.setPrivacy({ workspace, privacy })
    } catch (e) {
      toast.error("Could not save privacy", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-3 rounded-lg bg-muted/50 px-3 py-2 text-sm">
        Others see you as
        <OwnStatus className="text-sm leading-5" />
      </div>
      <div className="-mx-2 grid gap-1" data-tour="privacy">
        <PrivacySwitches privacy={privacy} onChange={save} />
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        For all your devices. The relay still knows when one is connected.
      </p>
    </>
  )
}
