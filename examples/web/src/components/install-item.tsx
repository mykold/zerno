import { EllipsisVerticalIcon, ShareIcon } from "lucide-react"

import { AppItem } from "@/components/app-item"
import type { Install } from "@/hooks/install"

const INLINE_ICON = "inline size-3.5 align-[-0.125em]"

export function InstallSteps({ install }: { install: Install }) {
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
  if (install.kind === "windows") {
    return <>Tells you about messages while its window is closed</>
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
  const isWindows = install.kind === "windows"
  if (isWindows) action = { label: "Download", onClick: install.install }

  return (
    <AppItem
      title={isWindows ? "Zerno for Windows" : "Install zerno-web"}
      description={<InstallSteps install={install} />}
      action={action}
      variant={variant}
      className={className}
    />
  )
}
