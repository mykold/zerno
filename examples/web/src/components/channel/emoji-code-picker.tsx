import { useEffect, useState } from "react"

import { Emoji } from "@/components/emoji"
import { useSuggestionPicker } from "./suggestion-picker"

const MAX_SUGGESTIONS = 8

// Not after a letter or a digit, so times and addresses stay as they are
const QUERY_PATTERN = /(?<![\p{L}\p{N}_:]):([a-z0-9_+-]{2,})$/iu
const CODE_PATTERN = /(?<![\p{L}\p{N}_:]):([a-z0-9_+-]+):$/iu
const START_PATTERN = /:[a-z0-9_+-]*$/i

type EmojiData = typeof import("@/lib/emoji-data")

/** Suggests emoji while a `:code` is typed */
export function useEmojiCodePicker(
  content: string,
  setContent: (content: string) => void,
  textarea: React.RefObject<HTMLTextAreaElement | null>
) {
  const [data, setData] = useState<EmojiData>()

  const picker = useSuggestionPicker({
    label: "Emoji",
    content,
    setContent,
    textarea,
    pattern: QUERY_PATTERN,
    suggest: (query) => {
      if (!data) return []
      return data
        .findCodes(query.toLowerCase(), MAX_SUGGESTIONS)
        .map((code) => {
          const emoji = data.EMOJI_BY_CODE.get(code)!
          return {
            id: code,
            text: emoji,
            row: (
              <>
                <Emoji emoji={emoji} />
                <span className="truncate">:{code}:</span>
              </>
            ),
          }
        })
    },
  })

  const isNeeded = !data && START_PATTERN.test(picker.before)
  useEffect(() => {
    if (!isNeeded) return
    import("@/lib/emoji-data").then(setData).catch(console.error)
  }, [isNeeded])

  /** What to put instead of the `:code:` that ends here, if there is one */
  const complete = (before: string): string | undefined => {
    const match = CODE_PATTERN.exec(before)
    const emoji = match && data?.EMOJI_BY_CODE.get(match[1].toLowerCase())
    if (!emoji) return undefined
    return before.slice(0, match.index) + emoji
  }

  return { ...picker, complete }
}
