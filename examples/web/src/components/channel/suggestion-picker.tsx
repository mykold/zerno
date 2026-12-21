import { useState, type ReactNode } from "react"
import { flushSync } from "react-dom"

import { cn } from "cn"

export interface Suggestion {
  id: string
  /** Replaces what was typed */
  text: string
  row: ReactNode
  onPick?: () => void
}

export interface SuggestionPickerProps {
  label: string
  content: string
  setContent: (content: string) => void
  textarea: React.RefObject<HTMLTextAreaElement | null>
  /** Matches what is typed up to the caret, the first group is the query */
  pattern: RegExp
  suggest: (query: string) => Suggestion[]
}

/** Puts the caret at `caret` of the new content */
export function setText(
  textarea: React.RefObject<HTMLTextAreaElement | null>,
  setContent: (content: string) => void,
  content: string,
  caret: number
) {
  // Synchronous, or React writes the value later and the caret jumps to the
  // end
  flushSync(() => setContent(content))
  textarea.current?.setSelectionRange(caret, caret)
}

/** A list of suggestions for what is being typed, the keyboard picks from it */
export function useSuggestionPicker({
  label,
  content,
  setContent,
  textarea,
  pattern,
  suggest,
}: SuggestionPickerProps) {
  const [caret, setCaret] = useState(0)
  const [active, setActive] = useState(0)
  const [dismissed, setDismissed] = useState<string | null>(null)

  const before = content.slice(0, caret)
  const query = pattern.exec(before)?.[1]

  let suggestions: Suggestion[] = []
  if (query !== undefined && before !== dismissed) suggestions = suggest(query)
  const index = Math.min(active, suggestions.length - 1)

  const pick = (suggestion: Suggestion) => {
    // With the character that starts the query
    const start = before.length - query!.length - 1
    const next = start + suggestion.text.length
    suggestion.onPick?.()
    setText(
      textarea,
      setContent,
      content.slice(0, start) + suggestion.text + content.slice(caret),
      next
    )
    setCaret(next)
    setActive(0)
  }

  /** Handles the key when the picker is open, returns whether it did */
  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (suggestions.length === 0) return false

    switch (e.key) {
      case "ArrowDown":
        setActive((index + 1) % suggestions.length)
        break
      case "ArrowUp":
        setActive((index - 1 + suggestions.length) % suggestions.length)
        break
      case "Enter":
      case "Tab":
        pick(suggestions[index])
        break
      case "Escape":
        setDismissed(before)
        break
      default:
        return false
    }

    e.preventDefault()
    return true
  }

  const trackCaret = (e: React.SyntheticEvent<HTMLTextAreaElement>) =>
    setCaret(e.currentTarget.selectionStart)

  const list = suggestions.length > 0 && (
    <ul
      role="listbox"
      aria-label={label}
      className="grid gap-0.5 rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
    >
      {suggestions.map((suggestion, i) => (
        <li
          key={suggestion.id}
          role="option"
          aria-selected={i === index}
          // Keeps focus in the textarea
          onPointerDown={(e) => e.preventDefault()}
          onClick={() => pick(suggestion)}
          className={cn(
            "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
            "aria-selected:bg-accent aria-selected:text-accent-foreground"
          )}
        >
          {suggestion.row}
        </li>
      ))}
    </ul>
  )

  return { list, before, onKeyDown, trackCaret }
}
