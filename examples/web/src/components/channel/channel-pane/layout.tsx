import { ChevronRightIcon } from "lucide-react"

import { Item, ItemActions, ItemContent, ItemMedia } from "@/components/ui/item"
import { cn } from "cn"

// MARK: PaneBody

export function PaneBody({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-y-auto p-4",
        className
      )}
      {...props}
    />
  )
}

// MARK: PaneFooter

export function PaneFooter(props: React.ComponentProps<"div">) {
  return <div className="flex shrink-0 flex-col gap-2 p-4" {...props} />
}

// MARK: List

export function List({ children }: { children: React.ReactNode }) {
  return <div className="-mx-4 flex flex-col divide-y">{children}</div>
}

// MARK: ListButton

export function ListButton({
  icon,
  onClick,
  children,
  actions,
  chevron = true,
  isDestructive,
}: {
  icon?: React.ReactNode
  onClick: () => void
  children: React.ReactNode
  actions?: React.ReactNode
  chevron?: boolean
  isDestructive?: boolean
}) {
  return (
    <Item
      asChild
      size="xs"
      className={cn(
        "cursor-pointer rounded-none border-0 px-4 text-left hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-0",
        isDestructive && "text-destructive"
      )}
    >
      <button type="button" onClick={onClick}>
        {icon && <ItemMedia variant="icon">{icon}</ItemMedia>}
        <ItemContent className="min-w-0">{children}</ItemContent>
        <ItemActions className="text-muted-foreground">
          {actions}
          {chevron && <ChevronRightIcon className="size-4" />}
        </ItemActions>
      </button>
    </Item>
  )
}

// MARK: Details

export function Details({ children }: { children: React.ReactNode }) {
  return <dl className="-mx-4 divide-y">{children}</dl>
}

// MARK: Detail

export function Detail({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1.5">{children}</dd>
    </div>
  )
}
