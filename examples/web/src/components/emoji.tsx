import { EMOJI_PATTERN } from "@/lib/emoji-pattern"
import { cn } from "cn"

export interface EmojiProps {
  emoji: string
  className?: string
}

/**
 * The color is one that no text has. Safari on iOS draws whatever comes next
 * in the last color of the emoji, unless it has to set another color for it.
 */
export function Emoji({ emoji, className }: EmojiProps) {
  return (
    <span
      className={cn(
        "mx-[0.04em] inline-block size-[1em] align-[-0.12em] font-emoji text-[1.25em] font-normal text-[#010101] not-italic",
        className,
        // Last: a size of text in `className` takes the one before it away
        "leading-none"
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
