import { useState } from "react"

import { Button } from "@/components/ui/button"
import { Choice } from "@/components/settings/choice"
import type { Install } from "@/hooks/install"
import { systemOf } from "@/lib/device"

const SYSTEMS = ["Windows", "Linux", "macOS"] as const
type System = (typeof SYSTEMS)[number]

const DOWNLOADS = {
  Windows: {
    href: "/desktop/ZernoSetup.exe",
    about:
      "If Windows warns about an unknown app, choose More info, then Run anyway",
  },
  Linux: {
    href: "/desktop/Zerno.AppImage",
    about: "An AppImage. Allow it to run as a program, then open it",
  },
}

function thisSystem(): System {
  const system = systemOf(navigator.userAgent)
  return SYSTEMS.find((name) => name === system) ?? "Windows"
}

export interface DownloadItemProps {
  /** The browser can install the site itself, all there is on a Mac */
  install?: Install
}

/** The desktop app for each system, at first for the one of this computer */
export function DownloadItem({ install }: DownloadItemProps) {
  const [system, setSystem] = useState(thisSystem)

  return (
    <div className="mb-1 grid gap-3 rounded-lg border p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">Desktop app</p>
        <Choice
          label="System"
          value={system}
          options={SYSTEMS}
          onChange={setSystem}
          show={(name) => name}
        />
      </div>

      <div className="flex min-h-10 items-center justify-between gap-3 text-muted-foreground">
        {system === "macOS" ? (
          <MacDownload install={install} />
        ) : (
          <>
            <p>{DOWNLOADS[system].about}</p>
            <Button size="sm" asChild>
              <a href={DOWNLOADS[system].href} download>
                Download
              </a>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

function MacDownload({ install }: DownloadItemProps) {
  const canInstall = thisSystem() === "macOS" && install?.kind === "prompt"
  return (
    <>
      <p>Not available yet</p>
      {canInstall && (
        <Button size="sm" variant="outline" onClick={install.install}>
          Install from browser
        </Button>
      )}
    </>
  )
}
