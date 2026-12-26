import { useState } from "react"
import { toast } from "sonner"

import { Quoted } from "@/components/quoted"
import { DeviceRow } from "@/components/settings/device-row"
import { RemoveDeviceDialog } from "@/components/settings/remove-device-dialog"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { useAppContext } from "@/app-context"
import { useOwnDevices, type OwnDevice } from "@/hooks/devices"
import { deviceCode } from "@/lib/device-link"

export function DevicesTab() {
  const { workspace, service } = useAppContext()
  const { current, others } = useOwnDevices()
  const [editingId, setEditingId] = useState<string>()
  const [removing, setRemoving] = useState<{
    device: OwnDevice
    isPossible: boolean
  }>()

  const askToRemove = async (device: OwnDevice) => {
    const isPossible = await service.workspaces.canUnlinkDevice({
      workspace,
      device: device.id,
    })
    setRemoving({ device, isPossible })
  }

  const renderRow = (device: OwnDevice) => (
    <DeviceRow
      key={device.id}
      device={device}
      isEditing={editingId === device.id}
      setIsEditing={(isEditing) =>
        setEditingId(isEditing ? device.id : undefined)
      }
      onRemove={device === current ? undefined : () => askToRemove(device)}
    />
  )

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        Each device reads and writes as you. Name them to tell them apart.
      </p>
      {current && (
        <section aria-label="This device">
          <h4 className="text-xs text-muted-foreground">This device</h4>
          <div className="-mx-4">{renderRow(current)}</div>
        </section>
      )}
      {others.length > 0 && (
        <section className="mt-3" aria-label="Other devices">
          <h4 className="text-xs text-muted-foreground">Other devices</h4>
          <div className="-mx-4 flex flex-col divide-y">
            {others.map(renderRow)}
          </div>
        </section>
      )}
      <LinkDevice />
      <RemoveDeviceDialog
        device={removing?.device}
        isPossible={!!removing?.isPossible}
        onClose={() => setRemoving(undefined)}
      />
    </>
  )
}

// MARK: LinkDevice

function LinkDevice() {
  const { workspace, service } = useAppContext()
  const [code, setCode] = useState("")
  const [isLinking, setIsLinking] = useState(false)

  const link = async () => {
    if (!code.trim()) return
    setIsLinking(true)
    try {
      await service.workspaces.linkDevice({
        workspace,
        code: deviceCode(code),
      })
      setCode("")
      toast.success("Device linked")
    } catch (e) {
      toast.error("Could not link device", {
        description: (e as Error).message,
      })
    }
    setIsLinking(false)
  }

  return (
    <section
      className="mt-4 grid gap-1.5"
      aria-label="Link a device"
      data-tour="link-device"
    >
      <h4 className="text-xs text-muted-foreground">Link a device</h4>
      <p className="text-sm text-muted-foreground">
        On the new device open Zerno and choose{" "}
        <Quoted>Link to an account</Quoted>. Scan its code with the camera of
        this device, or paste its link here.
      </p>
      <InputGroup className="mt-1">
        <InputGroupInput
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && link()}
          placeholder="Paste a device link"
          aria-label="Device link"
          autoComplete="off"
        />
        <InputGroupAddon align="inline-end">
          <InputGroupButton
            size="xs"
            onClick={link}
            disabled={isLinking || !code.trim()}
          >
            Link
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </section>
  )
}
