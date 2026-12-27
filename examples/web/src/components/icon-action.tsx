import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"

export interface IconActionProps {
  /** What it does, shown above it */
  label: string
  onClick: () => void
  disabled?: boolean
  isPressed?: boolean
  children: React.ReactNode
}

/** A small icon that says what it does */
export function IconAction({
  label,
  onClick,
  disabled,
  isPressed,
  children,
}: IconActionProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          aria-expanded={isPressed}
          disabled={disabled}
          onClick={onClick}
          className="shrink-0 text-muted-foreground hover:text-foreground [&_svg]:size-4"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
