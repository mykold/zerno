import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import {
  MonitorIcon,
  PencilIcon,
  SmartphoneIcon,
  TabletIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import { toast } from "sonner"
import { useDevices, useDocSelector } from "zerno-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAppContext } from "@/app-context"
import { useOnlineDevices } from "@/hooks/presence"
import { deviceCode } from "@/lib/device-link"
import type { ZernoDevice } from "@/service"
import { formatDate, formatDaysAgo } from "@/utilities"

const DEVICE_KINDS: [ZernoDevice["kind"], string, LucideIcon][] = [
  ["phone", "Phone", SmartphoneIcon],
  ["tablet", "Tablet", TabletIcon],
  ["desktop", "Desktop", MonitorIcon],
]

const DEVICE_ICONS: Record<ZernoDevice["kind"], LucideIcon> = {
  phone: SmartphoneIcon,
  tablet: TabletIcon,
  desktop: MonitorIcon,
}

// Builds before this day did not note when a device was online
const SEEN_SINCE = new Date(2026, 11, 24).getTime()

interface DeviceRow {
  id: string
  name: string
  record?: ZernoDevice
  isOnline: boolean
}

/** The ones in use first */
function compareDevices(a: DeviceRow, b: DeviceRow): number {
  return (
    Number(b.isOnline) - Number(a.isOnline) ||
    (b.record?.seen ?? 0) - (a.record?.seen ?? 0) ||
    (b.record?.added ?? 0) - (a.record?.added ?? 0)
  )
}

function DeviceTimes({ row: { record, isOnline } }: { row: DeviceRow }) {
  const seen = record?.seen
  return (
    <span className="flex flex-wrap gap-x-3 text-xs text-muted-foreground">
      {isOnline && (
        <span className="flex items-center gap-1.5 text-foreground">
          <span aria-hidden className="size-2 rounded-full bg-online" />
          Online
        </span>
      )}
      {!isOnline && (
        <span title={seen ? formatDate(seen) : undefined}>
          Last online{" "}
          <span className="text-foreground">
            {seen ? formatDaysAgo(seen) : `${formatDate(SEEN_SINCE)} or before`}
          </span>
        </span>
      )}
      {record?.added && (
        <span title={formatDate(record.added)}>
          Added{" "}
          <span className="text-foreground">{formatDaysAgo(record.added)}</span>
        </span>
      )}
    </span>
  )
}

export function DevicesTab() {
  const { workspace, account, service } = useAppContext()
  const devices = useDevices(account)
  const records = useDocSelector(workspace, (d) => d.devices)
  const online = useOnlineDevices()
  const me = service.zerno.identity.id
  const [code, setCode] = useState("")
  const [isLinking, setIsLinking] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [removing, setRemoving] = useState<{
    id: string
    name: string
    isPossible: boolean
  }>()
  const rows = useRef(new Map<string, HTMLButtonElement>())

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

  const askToRemove = async (id: string, name: string) => {
    const isPossible = await service.workspaces.canUnlinkDevice({
      workspace,
      device: id,
    })
    setRemoving({ id, name, isPossible })
  }

  const unlink = async (device: string) => {
    setRemoving(undefined)
    try {
      await service.workspaces.unlinkDevice({ workspace, device })
      toast.success("Device removed")
    } catch (e) {
      toast.error("Could not remove device", {
        description: (e as Error).message,
      })
    }
  }

  const stopEditing = (id: string) => {
    flushSync(() => setEditing(undefined))
    rows.current.get(id)?.focus()
  }

  const save = (id: string, kind: ZernoDevice["kind"], name: string) => {
    try {
      service.workspaces.editDevice({ workspace, id, kind, name })
    } catch (e) {
      toast.error("Could not save device", {
        description: (e as Error).message,
      })
      return
    }
    stopEditing(id)
  }

  let own: DeviceRow | undefined
  const others: DeviceRow[] = []
  for (const id of devices) {
    const record = records[id]
    const name = record?.name ?? `Unnamed device ${id.slice(0, 6)}`
    const row = { id, name, record, isOnline: id === me || online.has(id) }
    if (id === me) own = row
    else others.push(row)
  }
  others.sort(compareDevices)

  const renderRow = (row: DeviceRow) => {
    const { id, name, record } = row
    if (editing === id) {
      return (
        <div key={id} className="px-4 py-1.5">
          <DeviceEditor
            kind={record?.kind ?? "desktop"}
            name={record?.name ?? ""}
            onCancel={() => stopEditing(id)}
            onSave={(kind, name) => save(id, kind, name)}
          />
        </div>
      )
    }

    const Icon = DEVICE_ICONS[record?.kind ?? "desktop"]
    return (
      <div key={id} className="flex min-w-0 items-center gap-2 pr-4">
        <button
          type="button"
          ref={(button) => {
            if (button) rows.current.set(id, button)
            else rows.current.delete(id)
          }}
          aria-label={`Rename ${name}`}
          onClick={() => setEditing(id)}
          className="group/row flex min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
        >
          <Icon className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 flex-col">
            <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
              <span className="truncate">{name}</span>
              <PencilIcon className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 pointer-coarse:opacity-100" />
            </span>
            <DeviceTimes row={row} />
          </span>
        </button>
        {id !== me && (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon-xs"
                className="text-muted-foreground"
                aria-label={`Remove ${name}`}
                onClick={() => askToRemove(id, name)}
              >
                <Trash2Icon />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" className="text-xs">
              Remove device
            </TooltipContent>
          </Tooltip>
        )}
      </div>
    )
  }

  return (
    <>
      <p className="mb-4 text-sm text-muted-foreground">
        Each device reads and writes as you. Name them to tell them apart.
      </p>
      {own && (
        <section aria-label="This device">
          <h4 className="text-xs text-muted-foreground">This device</h4>
          <div className="-mx-4">{renderRow(own)}</div>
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

      <section
        className="mt-4 grid gap-1.5"
        aria-label="Link a device"
        data-tour="link-device"
      >
        <h4 className="text-xs text-muted-foreground">Link a device</h4>
        <p className="text-sm text-muted-foreground">
          On the new device open Zerno and choose Link to an account. Scan its
          code with the camera of this device, or paste its link here.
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

      <Dialog
        open={removing !== undefined}
        onOpenChange={(open) => !open && setRemoving(undefined)}
      >
        {removing?.isPossible === false && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{removing.name} cannot be removed here</DialogTitle>
              <DialogDescription>
                This device got into your account through it, so both would lose
                the account. Remove a device from the one that linked it.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Close</Button>
              </DialogClose>
            </DialogFooter>
          </DialogContent>
        )}
        {removing?.isPossible && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Remove {removing.name}?</DialogTitle>
              <DialogDescription>
                It stops getting new messages. What it already has stays on it,
                and notes created on it stay open there.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">Cancel</Button>
              </DialogClose>
              <Button
                variant="destructive"
                onClick={() => unlink(removing.id)}
                autoFocus
              >
                Remove
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}

interface DeviceEditorProps {
  kind: ZernoDevice["kind"]
  name: string
  onCancel: () => void
  onSave: (kind: ZernoDevice["kind"], name: string) => void
}

function DeviceEditor({
  kind: oldKind,
  name: oldName,
  onCancel,
  onSave,
}: DeviceEditorProps) {
  const [kind, setKind] = useState(oldKind)
  const [name, setName] = useState(oldName)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      onCancel()
      return
    }
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    onSave(kind, name)
  }

  return (
    <div
      data-inline-editor
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-1.5 py-1"
    >
      <div className="flex min-w-0 items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={kind}
          onValueChange={(v) => v && setKind(v as ZernoDevice["kind"])}
          aria-label="Device type"
        >
          {DEVICE_KINDS.map(([value, label, Icon]) => (
            <ToggleGroupItem
              key={value}
              value={value}
              aria-label={label}
              className="text-muted-foreground data-[state=on]:text-foreground"
            >
              <Icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Device name"
          autoComplete="off"
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          className="h-7 min-w-0 flex-1"
        />
      </div>
      <div className="flex gap-3">
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-muted-foreground"
          onClick={onCancel}
        >
          <span className="pointer-coarse:hidden">escape to </span>cancel
        </Button>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-muted-foreground"
          onClick={() => onSave(kind, name)}
          disabled={!name.trim()}
        >
          <span className="pointer-coarse:hidden">enter to </span>save
        </Button>
      </div>
    </div>
  )
}
