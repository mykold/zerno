import { useState, type ReactNode } from "react"

import { Button } from "@/components/ui/button"
import { Quoted } from "@/components/quoted"
import { Choice } from "@/components/settings/choice"
import { systemOf } from "@/lib/device"

const SYSTEMS = ["Windows", "Linux", "macOS"] as const
type System = Exclude<(typeof SYSTEMS)[number], "macOS">

const DOWNLOADS: Record<System, { href: string; about: ReactNode }> = {
  Windows: {
    href: "/desktop/ZernoSetup.exe",
    about: (
      <>
        Zerno is not signed with a Microsoft certificate, so Windows asks before
        the first start. Press <Quoted>More info</Quoted>, then{" "}
        <Quoted>Run anyway</Quoted>.
      </>
    ),
  },
  Linux: {
    href: "/desktop/Zerno.AppImage",
    about: (
      <>
        An <Quoted>AppImage</Quoted>, one file that needs no installing. Allow
        it to run as a program in its properties, then open it.
      </>
    ),
  },
}

const SOURCE = `${import.meta.env.REPO_URL}/tree/main/examples/desktop#build-it-yourself`
const LINK = "text-foreground underline underline-offset-4"

/** The desktop app for each system, at first for the one of this computer */
export function DownloadItem() {
  const [system, setSystem] = useState<System>(
    systemOf(navigator.userAgent) === "Linux" ? "Linux" : "Windows"
  )
  const { href, about } = DOWNLOADS[system]

  return (
    <section
      aria-label="Desktop app"
      className="mb-1 grid gap-3 rounded-lg border p-3 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="font-medium">Desktop app</h4>
        <Choice
          label="System"
          value={system}
          options={SYSTEMS}
          onChange={(system) => {
            if (system !== "macOS") setSystem(system)
          }}
          show={(name) => name}
          describe={(name) =>
            name === "macOS" ? "macOS, not available yet" : undefined
          }
          isDisabled={(name) => name === "macOS"}
        />
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-muted-foreground">
          Stays in the tray, tells about messages with the window closed, and
          can open when you log in.
        </p>
        <Button size="sm" asChild>
          <a href={href} download>
            Download
          </a>
        </Button>
      </div>

      <div className="grid gap-1.5 border-t pt-3 text-xs text-muted-foreground">
        <p>{about}</p>
        <p>
          You do not have to trust this file.{" "}
          <a href={SOURCE} target="_blank" rel="noreferrer" className={LINK}>
            Build it yourself
          </a>{" "}
          from the open code, or stay in the browser, everything works here too.
        </p>
      </div>
    </section>
  )
}
