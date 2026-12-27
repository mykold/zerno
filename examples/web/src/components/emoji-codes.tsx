import { useEffect, useMemo, useRef, useState } from "react"

import { Emoji } from "@/components/emoji"
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover"
import { useQuickReactions } from "@/hooks/reactions"
import { writtenField, type WrittenField } from "@/lib/text-field"
import { cn } from "cn"

const MAX_SUGGESTIONS = 8

// Not after a letter or a digit, so times and addresses stay as they are
const QUERY_PATTERN = /(?<![\p{L}\p{N}_:]):([a-z0-9_+-]*)$/iu
const CODE_PATTERN = /(?<![\p{L}\p{N}_:]):([a-z0-9_+-]+):$/iu

type EmojiData = typeof import("@/lib/emoji-data")

interface Typed {
  field: WrittenField
  query: string
}

interface Suggestion {
  emoji: string
  code: string
}

function suggest(
  data: EmojiData | undefined,
  query: string,
  quick: string[]
): Suggestion[] {
  if (!data) return []
  const found: Suggestion[] = []
  if (query === "") {
    for (const emoji of quick) {
      const code = data.EMOJI_BY_CHARACTER.get(emoji)?.codes[0]
      if (code) found.push({ emoji, code })
    }
    return found
  }
  for (const code of data.findCodes(query.toLowerCase(), MAX_SUGGESTIONS)) {
    found.push({ emoji: data.EMOJI_BY_CODE.get(code)!, code })
  }
  return found
}

/**
 * Suggests emoji from the moment a `:` is typed, in every field where text is
 * written. There is one for the whole app, the field keeps the focus
 */
export function EmojiCodes() {
  const [typed, setTyped] = useState<Typed>()
  const [data, setData] = useState<EmojiData>()
  const [active, setActive] = useState(-1)
  const [quick, remember] = useQuickReactions()
  const isDismissed = useRef(false)

  const query = typed?.query
  const suggestions = useMemo(
    () => (query === undefined ? [] : suggest(data, query, quick)),
    [query, data, quick]
  )

  const pick = ({ emoji }: Suggestion, length = typed!.query.length) => {
    typed!.field.replace(length + 1, emoji)
    setTyped(undefined)
    remember(emoji)
  }

  // MARK: What is typed

  const isOpen = !!typed
  useEffect(() => {
    const read = (target: EventTarget | null, isInput: boolean) => {
      const field = writtenField(target)
      const before = field?.before()
      const query = QUERY_PATTERN.exec(before ?? "")?.[1]
      if (!field || query === undefined) {
        isDismissed.current = false
        setTyped(undefined)
        const code = isInput && CODE_PATTERN.exec(before ?? "")
        const emoji = code && data?.EMOJI_BY_CODE.get(code[1].toLowerCase())
        if (emoji) field!.replace(code[0].length, emoji)
        return
      }
      // Moving the caret to a `:` does not open anything
      if (isDismissed.current || (!isOpen && !isInput)) return
      setTyped({ field, query })
      // `:D` and Enter is a smile and a new line, not the first of the list
      setActive(query.length < 2 ? -1 : 0)
    }

    const onInput = (e: Event) => {
      const { inputType } = e as InputEvent
      const isInput = /^insert(Text|CompositionText)$/.test(inputType)
      // An editor reads what was typed after this
      setTimeout(() => read(e.target, isInput))
    }
    const onSelection = () => {
      if (isOpen) setTimeout(() => read(document.activeElement, false))
    }
    const onBlur = () => setTyped(undefined)
    document.addEventListener("input", onInput)
    document.addEventListener("selectionchange", onSelection)
    document.addEventListener("focusout", onBlur)
    return () => {
      document.removeEventListener("input", onInput)
      document.removeEventListener("selectionchange", onSelection)
      document.removeEventListener("focusout", onBlur)
    }
  }, [data, isOpen])

  useEffect(() => {
    if (!isOpen || data) return
    import("@/lib/emoji-data").then(setData).catch(console.error)
  }, [isOpen, data])

  // MARK: Keys

  const onKey = (key: string): boolean => {
    const { length } = suggestions
    switch (key) {
      case "ArrowDown":
        setActive((active + 1) % length)
        return true
      case "ArrowUp":
        setActive(active <= 0 ? length - 1 : active - 1)
        return true
      case "Enter":
      case "Tab": {
        // The last letters, or the end of the code, may not be in the list yet
        const now = QUERY_PATTERN.exec(typed!.field.before() ?? "")?.[1]
        if (now === undefined) return false
        if (now !== typed!.query) {
          const [first] = now.length < 2 ? [] : suggest(data, now, quick)
          if (first) pick(first, now.length)
          return !!first
        }
        if (active < 0) return false
        pick(suggestions[Math.min(active, length - 1)])
        return true
      }
      case "Escape":
        isDismissed.current = true
        setTyped(undefined)
        return true
    }
    return false
  }
  const latestOnKey = useRef(onKey)
  useEffect(() => {
    latestOnKey.current = onKey
  })

  const isShown = suggestions.length > 0
  useEffect(() => {
    if (!isShown) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
        return
      }
      if (!latestOnKey.current(e.key)) return
      e.preventDefault()
      e.stopPropagation()
    }
    // Before the field and the app do something with them
    window.addEventListener("keydown", onKeyDown, true)
    return () => window.removeEventListener("keydown", onKeyDown, true)
  }, [isShown])

  const anchor = useMemo(() => {
    const getBoundingClientRect = () =>
      typed ? typed.field.rect(typed.query.length + 1) : new DOMRect()
    return { current: { getBoundingClientRect } }
  }, [typed])

  return (
    <Popover open={isShown} onOpenChange={() => setTyped(undefined)}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        ref={keepFocus}
        align="start"
        sideOffset={8}
        className="w-64 p-1"
        onOpenAutoFocus={(e) => e.preventDefault()}
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <ul role="listbox" aria-label="Emoji" className="grid gap-0.5">
          {suggestions.map((suggestion, i) => (
            <li
              key={suggestion.code}
              role="option"
              aria-selected={i === active}
              onClick={() => pick(suggestion)}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent/60",
                "aria-selected:bg-accent aria-selected:text-accent-foreground"
              )}
            >
              <Emoji emoji={suggestion.emoji} />
              <span className="truncate">:{suggestion.code}:</span>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  )
}

/** A press stays in the list: the field has the focus, a dialog stays open */
function keepFocus(list: HTMLElement | null) {
  if (!list) return
  const onPress = (e: Event) => {
    e.preventDefault()
    e.stopPropagation()
  }
  list.addEventListener("pointerdown", onPress)
  list.addEventListener("mousedown", onPress)
  return () => {
    list.removeEventListener("pointerdown", onPress)
    list.removeEventListener("mousedown", onPress)
  }
}
