import { Button } from "@/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { cn } from "cn"

export interface EditorButtonProps {
  /** What it does, shown above it */
  label: string
  onClick: () => void
  /** Of those that stay pressed */
  isOn?: boolean
  disabled?: boolean
  className?: string
  children: React.ReactNode
}

export function EditorButton({
  label,
  onClick,
  isOn,
  disabled,
  className,
  children,
}: EditorButtonProps) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-lg"
          aria-label={label}
          aria-pressed={isOn}
          disabled={disabled}
          onClick={onClick}
          className={cn(
            "text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground [&_svg]:size-5",
            className
          )}
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent className="text-xs">{label}</TooltipContent>
    </Tooltip>
  )
}
