import {
  CalendarIcon,
  Columns3Icon,
  NotebookPenIcon,
  type LucideIcon,
} from "lucide-react"

import type { NoteKind } from "@/service"

const ICONS: Record<NoteKind, LucideIcon> = {
  note: NotebookPenIcon,
  board: Columns3Icon,
  event: CalendarIcon,
}

export interface NoteIconProps {
  kind: NoteKind | undefined
  className?: string
}

export function NoteIcon({ kind = "note", className }: NoteIconProps) {
  const Icon = ICONS[kind]
  return <Icon className={className} />
}
