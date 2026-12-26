import { EllipsisVerticalIcon, ShareIcon } from "lucide-react"

import { AppItem } from "@/components/app-item"
import { Quoted } from "@/components/quoted"
import type { Install } from "@/hooks/install"

const INLINE_ICON = "inline size-3.5 align-[-0.125em]"

export function InstallSteps({ install }: { install: Install }) {
  if (install.kind === "share") {
    return (
      <>
        Tap <ShareIcon className={INLINE_ICON} aria-label="Share" />, then{" "}
        <Quoted>Add to Home Screen</Quoted>
      </>
    )
  }
  if (install.kind === "menu") {
    return (
      <>
        Tap <EllipsisVerticalIcon className={INLINE_ICON} aria-label="Menu" />,
        then <Quoted>Install</Quoted>
      </>
    )
  }
  return <>Opens from your home screen and works offline</>
}

export interface InstallItemProps {
  install: Install
  className?: string
  variant?: React.ComponentProps<typeof AppItem>["variant"]
}

export function InstallItem({ install, className, variant }: InstallItemProps) {
  let action
  if (install.kind === "prompt") {
    action = { label: "Install", onClick: install.install }
  }

  return (
    <AppItem
      title="Install zerno-web"
      description={<InstallSteps install={install} />}
      action={action}
      variant={variant}
      className={className}
    />
  )
}
