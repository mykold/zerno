import {
  BookmarkIcon,
  CircleCheckIcon,
  CopyIcon,
  ForwardIcon,
  LinkIcon,
  PencilIcon,
  ReplyIcon,
  Trash2Icon,
} from "lucide-react"
import type { LucideIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { ContextMenuItem } from "@/components/ui/context-menu"
import { cn } from "cn"

export interface MessageAction {
  label: string
  icon: LucideIcon
  onSelect: () => void
  variant?: "default" | "destructive"
  disabled?: boolean
  /** Already done, picking it again takes it back */
  isDone?: boolean
  isInMenuOnly?: boolean
}

interface MessageActionsArgs {
  isOwn: boolean
  canEdit: boolean
  canDelete: boolean
  canReply: boolean
  canCopy: boolean
  onReply: () => void
  onForward: () => void
  /** Not in Saved itself */
  onSave?: () => void
  isSaved: boolean
  onCopy: () => void
  onCopyLink: () => void
  onSelect: () => void
  onEdit: () => void
  onDelete: () => void
}

// eslint-disable-next-line react-refresh/only-export-components
export function getMessageActions({
  isOwn,
  canEdit,
  canDelete,
  canReply,
  canCopy,
  onReply,
  onForward,
  onSave,
  isSaved,
  onCopy,
  onCopyLink,
  onSelect,
  onEdit,
  onDelete,
}: MessageActionsArgs): MessageAction[] {
  const actions: MessageAction[] = []
  if (canReply) {
    actions.push({
      label: "Reply",
      icon: ReplyIcon,
      onSelect: onReply,
    })
  }
  actions.push({
    label: "Forward",
    icon: ForwardIcon,
    onSelect: onForward,
  })
  if (onSave) {
    actions.push({
      label: isSaved ? "Remove from Saved" : "Save",
      icon: BookmarkIcon,
      onSelect: onSave,
      isDone: isSaved,
    })
  }
  if (canCopy) {
    actions.push({
      label: "Copy",
      icon: CopyIcon,
      onSelect: onCopy,
    })
  }
  actions.push(
    {
      label: "Copy link",
      icon: LinkIcon,
      onSelect: onCopyLink,
    },
    {
      label: "Select",
      icon: CircleCheckIcon,
      onSelect,
      isInMenuOnly: true,
    }
  )
  if (isOwn && canEdit) {
    actions.push({
      label: "Edit",
      icon: PencilIcon,
      onSelect: onEdit,
    })
  }
  if (isOwn) {
    actions.push({
      label: "Delete",
      icon: Trash2Icon,
      onSelect: onDelete,
      variant: "destructive",
      disabled: !canDelete,
    })
  }
  return actions
}

export function ActionIcon({ action }: { action: MessageAction }) {
  const { icon: Icon, isDone } = action
  return <Icon strokeWidth={1.5} className={cn(isDone && "fill-current")} />
}

const messageActionsClass =
  "pointer-events-none absolute top-0 left-full z-10 mt-0.5 ml-1 flex items-center gap-0.5 opacity-0 transition-opacity duration-100 group-hover/row:pointer-events-auto group-hover/row:opacity-100 has-focus-visible:pointer-events-auto has-focus-visible:opacity-100 @max-[54rem]/list:-top-4 @max-[54rem]/list:left-2 @max-[54rem]/list:mt-0 @max-[54rem]/list:ml-0 @max-[54rem]/list:rounded-md @max-[54rem]/list:border @max-[54rem]/list:bg-popover @max-[54rem]/list:shadow-sm"

interface MessageActionsProps {
  actions: MessageAction[]
}

export function MessageActionButtons({
  actions,
  children,
}: MessageActionsProps & { children?: React.ReactNode }) {
  const buttons = actions.filter((action) => !action.isInMenuOnly)
  return (
    <div
      className={messageActionsClass}
      onContextMenu={(e) => e.stopPropagation()}
    >
      {children}
      {buttons.map((action) => (
        <Button
          key={action.label}
          variant="ghost"
          size="icon-xs"
          aria-label={action.label}
          onClick={action.onSelect}
          disabled={action.disabled}
          className={cn(
            "text-muted-foreground",
            action.variant === "destructive" && "hover:text-destructive"
          )}
        >
          <ActionIcon action={action} />
        </Button>
      ))}
    </div>
  )
}

export function MessageActionMenuItems({ actions }: MessageActionsProps) {
  return actions.map((action) => (
    <ContextMenuItem
      key={action.label}
      onSelect={action.onSelect}
      variant={action.variant}
      disabled={action.disabled}
    >
      <ActionIcon action={action} />
      {action.label}
    </ContextMenuItem>
  ))
}
