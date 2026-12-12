import { useCallback } from "react"
import { useDocSelector } from "zerno-react"

import { useAppContext } from "@/app-context"

const NONE: string[] = []

/** Recently picked emoji, newest first, the same on all your devices */
export function useRecentEmoji(): [string[], (emoji: string) => void] {
  const { service, workspace } = useAppContext()
  const recent = useDocSelector(workspace, (d) => d.recentEmoji) ?? NONE
  const remember = useCallback(
    (emoji: string) => service.workspaces.rememberEmoji({ workspace, emoji }),
    [service, workspace]
  )
  return [recent, remember]
}
