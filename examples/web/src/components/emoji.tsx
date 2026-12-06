import { useState } from "react"

import { EMOJI_PATTERN, emojiUrl } from "@/lib/twemoji"
import { cn } from "cn"

export interface EmojiProps {
  emoji: string
  className?: string
}

export function Emoji({ emoji, className }: EmojiProps) {
  const [isFailed, setIsFailed] = useState(false)
  if (isFailed) return emoji

  return (
    <img
      src={emojiUrl(emoji)}
      alt={emoji}
      draggable={false}
      onError={() => setIsFailed(true)}
      className={cn(
        "mx-[0.05em] inline-block size-[1.25em] align-[-0.3em]",
        className
      )}
    />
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
