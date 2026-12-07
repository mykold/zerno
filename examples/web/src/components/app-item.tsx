import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"

export interface AppItemAction {
  label: string
  onClick: () => void
}

export interface AppItemProps {
  title: string
  description: React.ReactNode
  action?: AppItemAction
  className?: string
  variant?: React.ComponentProps<typeof Item>["variant"]
  children?: React.ReactNode
}

/** A row about the app itself: installing it, updating it */
export function AppItem({
  title,
  description,
  action,
  className,
  variant,
  children,
}: AppItemProps) {
  return (
    <Item size="sm" variant={variant} className={className}>
      <ItemMedia variant="image" className="rounded-lg">
        <img src="/apple-touch-icon.png" alt="" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="font-semibold">{title}</ItemTitle>
        <ItemDescription>{description}</ItemDescription>
      </ItemContent>
      <ItemActions>
        {action && (
          <Button size="sm" onClick={action.onClick}>
            {action.label}
          </Button>
        )}
        {children}
      </ItemActions>
    </Item>
  )
}
