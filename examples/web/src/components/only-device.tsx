import { Button } from "@/components/ui/button"
import { remindToLinkLater, useIsTimeToLink } from "@/hooks/devices"
import { openSettings } from "@/hooks/navigation"
import { detectDevice } from "@/lib/device"
import { cn } from "cn"

/** Asks to link a second device: the only copy of an account can get lost */
export function OnlyDevice({ className }: { className?: string }) {
  const isTimeToLink = useIsTimeToLink()
  if (!isTimeToLink) return null

  let other = "your phone"
  if (detectDevice().kind !== "desktop") other = "your computer"

  return (
    <section
      aria-label="Link a second device"
      className={cn(
        "flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border p-4 text-sm whitespace-normal",
        className
      )}
    >
      <div className="min-w-0 flex-[1_1_16rem]">
        <h2 className="font-semibold">Your account is only on this device</h2>
        <p className="text-muted-foreground">
          If you lose it, nobody can bring your account back. Link {other} too.
        </p>
      </div>
      <div className="ml-auto flex gap-2">
        <Button variant="ghost" size="sm" onClick={remindToLinkLater}>
          Later
        </Button>
        <Button size="sm" onClick={() => openSettings("devices")}>
          Link a device
        </Button>
      </div>
    </section>
  )
}
