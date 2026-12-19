import { TypingDots } from "@/components/typing-dots"
import { useOnline } from "@/hooks/use-online"
import { useProfile } from "@/hooks/use-profiles"
import { formatSeen } from "@/utilities"

export interface AccountStatusProps {
  id: string
  isTyping?: boolean
}

/** What someone else shows of themselves, nothing when they hide it */
export function AccountStatus({ id, isTyping }: AccountStatusProps) {
  const isOnline = useOnline().has(id)
  const seen = useProfile(id)?.seen

  let label: string
  if (isTyping) label = "Typing"
  else if (isOnline) label = "Online"
  else if (seen) label = formatSeen(seen)
  else return null

  return (
    <span className="flex items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      {isTyping && <TypingDots />}
      {!isTyping && isOnline && (
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-online" />
      )}
      <span className="truncate">{label}</span>
    </span>
  )
}
