import { lazy, Suspense, useState } from "react"
import { toast } from "sonner"
import { useDocHandle, useDocSelector } from "zerno-react"

import { ChannelIcon } from "@/components/channel-icon"
import { ErrorBoundary } from "@/components/error-boundary"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { PaneBody, PaneFooter } from "./layout"

const IconPicker = lazy(() => import("./icon-picker"))

// MARK: EditView

export function EditView({ channelUrl, setView }: ViewProps) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const channelName = useDocSelector(channel, (c) => c.name)
  const channelIcon = useDocSelector(channel, (c) => c.icon)
  const [name, setName] = useState(channelName)
  const [icon, setIcon] = useState(channelIcon)
  const isSame = name.trim() === channelName && icon === channelIcon

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await service.channels.edit({ channel, name: name.trim(), icon })
    } catch (e) {
      toast.error("Could not save the channel", {
        description: (e as Error).message,
      })
      return
    }
    setView({ name: "channel" })
  }

  return (
    <form onSubmit={save} className="contents">
      <PaneBody>
        <div className="grid gap-2">
          <Label htmlFor="channel-name">Name</Label>
          <Input
            id="channel-name"
            data-emoji-codes
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
        <div
          role="group"
          aria-label="Icon"
          className="flex min-h-0 flex-1 flex-col gap-2"
        >
          <div className="flex h-7 items-center gap-2 text-sm font-medium">
            Icon
            <ChannelIcon icon={icon} className="size-5" />
            {icon && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="ml-auto"
                onClick={() => setIcon(undefined)}
              >
                Remove icon
              </Button>
            )}
          </div>
          <ErrorBoundary
            fallback={() => (
              <p className="text-sm text-muted-foreground">
                Icons could not load
              </p>
            )}
          >
            <Suspense>
              <IconPicker icon={icon} onPick={setIcon} />
            </Suspense>
          </ErrorBoundary>
        </div>
      </PaneBody>
      <PaneFooter>
        <Button type="submit" disabled={!name.trim() || isSame}>
          Save
        </Button>
      </PaneFooter>
    </form>
  )
}
