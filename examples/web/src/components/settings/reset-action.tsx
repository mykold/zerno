import { RotateCcwIcon } from "lucide-react"

import { IconAction } from "@/components/icon-action"

export interface ResetActionProps {
  title: string
  /** Missing when there is nothing to reset, see `resetOf` */
  onReset?: () => void
}

export function ResetAction({ title, onReset }: ResetActionProps) {
  return (
    <IconAction
      label={`Reset ${title.toLowerCase()}`}
      disabled={!onReset}
      onClick={() => onReset?.()}
    >
      <RotateCcwIcon />
    </IconAction>
  )
}
