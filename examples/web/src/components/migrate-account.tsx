import { CloudOffIcon, DatabaseIcon, RotateCwIcon } from "lucide-react"
import { cn } from "cn"

import { ErrorScreen } from "@/components/error-screen"
import { SettingsButton } from "@/components/settings/settings-button"
import { Button } from "@/components/ui/button"
import { SYNC_MS, useMigrateWorkspace } from "@/hooks/database"

/** Before the app opens, so the rest of it knows only the newest data */
export function MigrateAccount() {
  const { isConnected, isMigrating, error } = useMigrateWorkspace()

  if (error) {
    return (
      <ErrorScreen
        icon={<DatabaseIcon />}
        title="Your account could not be updated"
        description="Nothing is lost, it stays as it was. Reload to try again."
        actions={
          <>
            <Button onClick={() => location.reload()}>
              <RotateCwIcon />
              Reload
            </Button>
            <SettingsButton />
          </>
        }
        error={error}
      />
    )
  }
  if (!isConnected && !isMigrating) {
    return (
      <ErrorScreen
        icon={<CloudOffIcon />}
        title="Connect to update your account"
        description="The new version needs the latest changes from your other devices. It goes on by itself once you are online."
        actions={<SettingsButton />}
      />
    )
  }
  return (
    <ErrorScreen
      icon={<DatabaseIcon />}
      title="Updating your account"
      description="It takes about 10 seconds and happens once. If you close Zerno, it starts again the next time."
      actions={<SettingsButton />}
    >
      <Progress isMigrating={isMigrating} />
    </ErrorScreen>
  )
}

// MARK: Progress

/** Waiting for the other devices takes a known time, saving hardly any */
function Progress({ isMigrating }: { isMigrating: boolean }) {
  let step = "Getting the latest changes from your other devices"
  if (isMigrating) step = "Saving your data in the new format"

  return (
    <div role="status" className="flex w-full max-w-72 flex-col gap-3">
      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          style={{ animationDuration: `${SYNC_MS}ms` }}
          className={cn(
            "h-full origin-left rounded-full bg-foreground",
            isMigrating ? "animate-pulse" : "animate-fill"
          )}
        />
      </div>
      <p className="text-center text-sm text-muted-foreground">{step}</p>
    </div>
  )
}
