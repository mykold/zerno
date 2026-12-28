import type { LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet"
import { cn } from "cn"

export interface MenuAction {
  label: string
  icon: LucideIcon
  onSelect: () => void
  variant?: "default" | "destructive"
  disabled?: boolean
  /** Already done, picking it again takes it back */
  isDone?: boolean
}

export function ActionIcon({ action }: { action: MenuAction }) {
  const { icon: Icon, isDone } = action
  return <Icon strokeWidth={1.5} className={cn(isDone && "fill-current")} />
}

export interface ActionSheetProps {
  title: string
  actions: MenuAction[]
  open: boolean
  setOpen: (open: boolean) => void
  /** Above the actions */
  children?: React.ReactNode
  /** Below them */
  footer?: React.ReactNode
}

/** A menu on a phone */
export function ActionSheet({
  title,
  actions,
  open,
  setOpen,
  children,
  footer,
}: ActionSheetProps) {
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetContent
        side="bottom"
        aria-describedby={undefined}
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
        className="gap-1 rounded-t-xl p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        {children}
        {actions.map((action) => (
          <Button
            key={action.label}
            variant="ghost"
            disabled={action.disabled}
            onClick={() => {
              setOpen(false)
              action.onSelect()
            }}
            className={cn(
              "h-11 justify-start gap-3 px-3 text-base [&_svg:not([class*='size-'])]:size-5",
              action.variant === "destructive" &&
                "text-destructive hover:text-destructive"
            )}
          >
            <ActionIcon action={action} />
            {action.label}
          </Button>
        ))}
        {footer}
      </SheetContent>
    </Sheet>
  )
}
