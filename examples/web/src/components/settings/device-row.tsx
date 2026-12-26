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

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAppContext } from "@/app-context"
import type { OwnDevice } from "@/hooks/devices"
import type { ZernoDevice } from "@/service"
import { formatDate, formatDaysAgo } from "@/utilities"

const KINDS: Record<ZernoDevice["kind"], { label: string; icon: LucideIcon }> =
  {
    phone: { label: "Phone", icon: SmartphoneIcon },
    tablet: { label: "Tablet", icon: TabletIcon },
    desktop: { label: "Desktop", icon: MonitorIcon },
  }

// Builds before this day did not note when a device was online
const SEEN_SINCE = new Date(2026, 11, 24).getTime()

// MARK: DeviceRow

export interface DeviceRowProps {
  device: OwnDevice
  isEditing: boolean
  setIsEditing: (isEditing: boolean) => void
  /** Without it the device cannot be removed */
  onRemove?: () => void
}

export function DeviceRow({
  device,
  isEditing,
  setIsEditing,
  onRemove,
}: DeviceRowProps) {
  const { workspace, service } = useAppContext()
  const button = useRef<HTMLButtonElement>(null)
  const { id, name, record } = device

  const stopEditing = () => {
    flushSync(() => setIsEditing(false))
    button.current?.focus()
  }

  const save = (kind: ZernoDevice["kind"], name: string) => {
    try {
      service.workspaces.editDevice({ workspace, id, kind, name })
    } catch (e) {
      toast.error("Could not save device", {
        description: (e as Error).message,
      })
      return
    }
    stopEditing()
  }

  if (isEditing) {
    return (
      <div className="px-4 py-1.5">
        <DeviceEditor
          kind={record.kind}
          name={record.name}
          onCancel={stopEditing}
          onSave={save}
        />
      </div>
    )
  }

  const { icon: Icon } = KINDS[record.kind]
  return (
    <div className="flex min-w-0 items-center gap-2 pr-4">
      <button
        type="button"
        ref={button}
        aria-label={`Rename ${name}`}
        onClick={() => setIsEditing(true)}
        className="group/row flex min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted/50"
      >
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <span className="flex min-w-0 flex-col">
          <span className="flex min-w-0 items-center gap-1.5 text-sm font-medium">
            <span className="truncate">{name}</span>
            <PencilIcon className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 pointer-coarse:opacity-100" />
          </span>
          <DeviceTimes device={device} />
        </span>
      </button>
      {onRemove && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={`Remove ${name}`}
              onClick={onRemove}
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

export function DeviceTimes({
  device: { record, isOnline },
}: {
  device: OwnDevice
}) {
  const { seen, added } = record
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
      {added && (
        <span title={formatDate(added)}>
          Added <span className="text-foreground">{formatDaysAgo(added)}</span>
        </span>
      )}
    </span>
  )
}

// MARK: DeviceEditor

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
          {Object.entries(KINDS).map(([value, { label, icon: Icon }]) => (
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
