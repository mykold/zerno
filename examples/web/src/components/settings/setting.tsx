import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { Label } from "@/components/ui/label"
import { cn } from "cn"

export interface SettingProps {
  title: string
  about?: React.ReactNode
  /** The control this names */
  htmlFor?: string
  /** Moves a wide control to its own line when there is no room */
  wraps?: boolean
  tour?: string
  children: React.ReactNode
}

/** A row with a name on the left and its control on the right */
export function Setting({
  title,
  about,
  htmlFor,
  wraps,
  tour,
  children,
}: SettingProps) {
  return (
    <Item size="xs" className="border-0 px-0" data-tour={tour}>
      <ItemContent className={cn(wraps ? "min-w-48" : "min-w-0")}>
        <ItemTitle>
          {htmlFor ? <Label htmlFor={htmlFor}>{title}</Label> : title}
        </ItemTitle>
        {about && <ItemDescription>{about}</ItemDescription>}
      </ItemContent>
      <ItemActions>{children}</ItemActions>
    </Item>
  )
}
