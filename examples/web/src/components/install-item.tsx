import { EllipsisVerticalIcon, ShareIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle,
} from "@/components/ui/item"
import type { Install } from "@/hooks/use-install"

const INLINE_ICON = "inline size-3.5 align-[-0.125em]"

function InstallSteps({ install }: { install: Install }) {
  if (install.kind === "share") {
    return (
      <>
        Tap <ShareIcon className={INLINE_ICON} aria-label="Share" />, then Add
        to Home Screen
      </>
    )
  }
  if (install.kind === "menu") {
    return (
      <>
        Tap <EllipsisVerticalIcon className={INLINE_ICON} aria-label="Menu" />,
        then Install
      </>
    )
  }
  return <>Opens from your home screen and works offline</>
}

export interface InstallItemProps {
  install: Install
  className?: string
  variant?: React.ComponentProps<typeof Item>["variant"]
  children?: React.ReactNode
}

export function InstallItem({
  install,
  className,
  variant,
  children,
}: InstallItemProps) {
  return (
    <Item size="sm" variant={variant} className={className}>
      <ItemMedia variant="image" className="rounded-lg">
        <img src="/apple-touch-icon.png" alt="" />
      </ItemMedia>
      <ItemContent className="min-w-0">
        <ItemTitle className="font-semibold">Install zerno-web</ItemTitle>
        <ItemDescription>
          <InstallSteps install={install} />
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        {install.kind === "prompt" && (
          <Button size="sm" onClick={install.install}>
            Install
          </Button>
        )}
        {children}
      </ItemActions>
    </Item>
  )
}
