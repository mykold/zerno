import { EMOJI_PATTERN } from "@/lib/emoji-pattern"
import { cn } from "cn"

export interface EmojiProps {
  emoji: string
  className?: string
}

export function Emoji({ emoji, className }: EmojiProps) {
  return (
    <span
      className={cn(
        "mx-[0.04em] inline-block size-[1em] align-[-0.12em] font-emoji text-[1.25em] leading-none font-normal not-italic",
        className
      )}
    >
      {emoji}
    </span>
  )
}

export function EmojiText({ text }: { text: string }) {
  const parts = text.split(EMOJI_PATTERN)
  if (parts.length === 1) return text

  return parts.map((part, i) => {
    if (i % 2 === 0) return part
    return <Emoji key={i} emoji={part} />
  })
}
