import {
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
      {buttons.map(({ label, icon: Icon, onSelect, variant, disabled }) => (
        <Button
          key={label}
          variant="ghost"
          size="icon-xs"
          aria-label={label}
          onClick={onSelect}
          disabled={disabled}
          className={cn(
            "text-muted-foreground",
            variant === "destructive" && "hover:text-destructive"
          )}
        >
          <Icon strokeWidth={1.5} />
        </Button>
      ))}
    </div>
  )
}

export function MessageActionMenuItems({ actions }: MessageActionsProps) {
  return actions.map(({ label, icon: Icon, onSelect, variant, disabled }) => (
    <ContextMenuItem
      key={label}
      onSelect={onSelect}
      variant={variant}
      disabled={disabled}
    >
      <Icon />
      {label}
    </ContextMenuItem>
  ))
}
