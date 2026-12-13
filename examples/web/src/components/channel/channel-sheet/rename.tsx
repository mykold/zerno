import { useState } from "react"
import { toast } from "sonner"
import { useDocHandle, useDocSelector } from "zerno-react"

import { SheetFooter } from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { useAppContext } from "@/app-context"
import type { ZernoChannel } from "@/service"

import type { ViewProps } from "./index"
import { SheetBody } from "./layout"

// MARK: RenameView

export function RenameView({ url, setView }: ViewProps) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(url, { suspense: true })
  const channelName = useDocSelector(channel, (c) => c.name)
  const [name, setName] = useState(channelName)

  const rename = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await service.workspaces.editChannel({ channel, name: name.trim() })
    } catch (e) {
      toast.error("Could not rename channel", {
        description: (e as Error).message,
      })
      return
    }
    setView({ name: "channel" })
  }

  return (
    <form onSubmit={rename} className="contents">
      <SheetBody>
        <div className="grid gap-2">
          <Label htmlFor="channel-name">Name</Label>
          <Input
            id="channel-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
      </SheetBody>
      <SheetFooter>
        <Button
          type="submit"
          disabled={!name.trim() || name.trim() === channelName}
        >
          Save
        </Button>
      </SheetFooter>
    </form>
  )
}
