import { ReplyIcon, XIcon } from "lucide-react"

import { AccountName } from "@/components/account-name"
import { MentionLabels } from "@/components/mention"
import { Button } from "@/components/ui/button"
import { messageText, type ZernoMessage } from "@/service"

export interface ReplyPreviewProps {
  /** `null` when it is not loaded on this device */
  message: ZernoMessage | null
  onShow: () => void
  onCancel: () => void
}

export function ReplyPreview({ message, onShow, onCancel }: ReplyPreviewProps) {
  return (
    <div className="mx-1 mt-1 flex min-w-0 items-center gap-2 rounded-xl bg-background/60 py-1 pr-1 pl-2 text-xs text-muted-foreground">
      <span className="h-4 w-0.5 shrink-0 rounded-full bg-primary/60" />
      <button
        type="button"
        aria-label="Show the message you reply to"
        onClick={onShow}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-sm text-left outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <ReplyIcon className="size-3.5 shrink-0" />
        {message ? (
          <>
            <span className="shrink-0 font-medium text-foreground">
              <AccountName id={message.author} />
            </span>
            <span className="min-w-0 flex-1 truncate">
              <MentionLabels content={messageText(message)} />
            </span>
          </>
        ) : (
          <span className="min-w-0 flex-1 truncate">An older message</span>
        )}
      </button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label="Cancel reply"
        onClick={onCancel}
      >
        <XIcon />
      </Button>
    </div>
  )
}
