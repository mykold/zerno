import { XIcon } from "lucide-react"

import type { MenuAction } from "@/components/action-sheet"

/** Looks the same wherever it is: the channel is gone from your list */
export const CLOSE_CHANNEL = {
  label: "Close channel",
  icon: XIcon,
  variant: "destructive",
} satisfies Partial<MenuAction>
