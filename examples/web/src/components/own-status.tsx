import { TypingDots } from "@/components/typing-dots"
import { useAppContext } from "@/app-context"
import { useOwnStatus, type OwnStatus } from "@/hooks/use-own-status"
import { useProfile } from "@/hooks/use-profiles"
import { formatSeen } from "@/utilities"
import { cn } from "cn"

const LABELS: Record<OwnStatus, string> = {
  connecting: "Connecting",
  offline: "Offline",
  typing: "Typing",
  online: "Online",
  seen: "Last seen",
  hidden: "Hidden",
}

/** What others see of you right now */
export function OwnStatus({ className }: { className?: string }) {
  const { account } = useAppContext()
  const seen = useProfile(account)?.seen
  const status = useOwnStatus()

  let label = LABELS[status]
  if (status === "seen" && seen) label = formatSeen(seen)

  return (
    <span
      className={cn(
        "flex items-center gap-1.5 text-xs leading-4 text-muted-foreground",
        className
      )}
    >
      {status === "typing" ? (
        <TypingDots />
      ) : (
        // Full while others see you here, empty while they do not
        <span
          aria-hidden
          className={cn(
            "size-2 shrink-0 rounded-full",
            status === "online"
              ? "bg-online"
              : "border-[1.5px] border-muted-foreground"
          )}
        />
      )}
      <span className="truncate">{label}</span>
    </span>
  )
}
