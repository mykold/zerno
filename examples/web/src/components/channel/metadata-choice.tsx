import { useId } from "react"
import {
  CalendarIcon,
  CalendarOffIcon,
  MapPinIcon,
  MapPinOffIcon,
} from "lucide-react"
import { toast } from "sonner"

import { useAppContext } from "@/app-context"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover"
import { Switch } from "@/components/ui/switch"
import { useIsMetadataKept } from "@/hooks/files"
import type { RemovedMetadata } from "@/lib/metadata"
import { formatDateTime } from "@/utilities"

export interface MetadataChoiceProps {
  /** Of the file */
  name: string
  metadata: RemovedMetadata
  /** Missing is as in the privacy settings */
  isKept: boolean | undefined
  onChange: (isKept: boolean) => void
  className: string
}

/** Whether others get to know where and when it was taken */
export function MetadataChoice({
  name,
  metadata,
  isKept: chosen,
  onChange,
  className,
}: MetadataChoiceProps) {
  const id = useId()
  const { workspace, service } = useAppContext()
  const isAlwaysKept = useIsMetadataKept()
  const isKept = chosen ?? isAlwaysKept
  const { place, takenAt, camera } = metadata

  let what = "date"
  let Icon = isKept ? CalendarIcon : CalendarOffIcon
  if (place) {
    what = takenAt === undefined ? "place" : "place and date"
    Icon = isKept ? MapPinIcon : MapPinOffIcon
  }

  const makeDefault = async () => {
    const { privacy } = workspace.fullDoc()
    try {
      await service.profiles.setPrivacy({
        workspace,
        privacy: { ...privacy, metadata: isKept },
      })
    } catch (e) {
      toast.error("Could not save privacy", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${isKept ? "Sends" : "Removes"} the ${what} of ${name}`}
          title={isKept ? `Sends the ${what}` : `Removes the ${what}`}
          className="absolute top-0 left-0 cursor-pointer rounded-full p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className={className}>
            <Icon />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-64">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor={id}>Send the {what}</Label>
          <Switch id={id} checked={isKept} onCheckedChange={onChange} />
        </div>
        <div className="grid text-xs text-muted-foreground">
          {takenAt !== undefined && <span>{formatDateTime(takenAt)}</span>}
          {place && (
            <span>
              {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
            </span>
          )}
          {camera && <span>{camera}</span>}
        </div>
        {isKept !== isAlwaysKept && (
          <Button variant="outline" size="sm" onClick={makeDefault}>
            Always {isKept ? "send" : "remove"}
          </Button>
        )}
      </PopoverContent>
    </Popover>
  )
}
