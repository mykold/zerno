import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react"
import { useDocText, useZerno, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useLiveText, type LiveState } from "@/hooks/use-live-text"
import type { NotePresence } from "@/hooks/use-note-presence"
import { useNames } from "@/hooks/use-profiles"
import { findPlace, type FreshWords, type LiveView } from "@/lib/live-text"
import type { ZernoNote } from "@/service"
import { accountColor } from "@/utilities"
import { cn } from "cn"

// The same in a textarea and in the copy behind it, or the carets are misplaced
const TITLE = "px-6 pt-6 pb-1 text-xl leading-8 font-semibold"
const TEXT = "px-6 pt-5 pb-16 text-base leading-7"
const FIELD =
  "absolute inset-0 size-full resize-none overflow-hidden bg-transparent outline-none placeholder:text-muted-foreground/60"
// Gives the textarea its height
const COPY =
  "pointer-events-none wrap-break-word whitespace-pre-wrap select-none"
// The copy shows the text, so that it can show who changes it
const SEE_THROUGH =
  "text-transparent caret-foreground selection:bg-blue-500/30 selection:text-transparent"

export interface NoteEditorProps {
  note: DocHandle<ZernoNote>
  doc: ZernoNote
  canWrite: boolean
  people: NotePresence[]
  onShare: (state: LiveState) => void
}

export function NoteEditor({
  note,
  doc,
  canWrite,
  people,
  onShare,
}: NoteEditorProps) {
  const zerno = useZerno()
  const { account } = useAppContext()
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const [title, setTitle] = useDocText(note, ["title"], titleRef, {
    message: account,
  })
  const device = useMemo(() => zerno.identity.id("string"), [zerno])
  const { view, fresh, textarea, props } = useLiveText({
    handle: note,
    field: "text",
    device,
    others: people,
    message: account,
    onShare,
  })

  const isNew = useRef(!doc.title && !doc.text)
  useEffect(() => {
    if (isNew.current) titleRef.current?.focus()
  }, [])

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
      <div className="relative shrink-0">
        <div aria-hidden className={cn(COPY, TITLE, "text-transparent")}>
          {title}
          {"\u200b"}
        </div>
        <textarea
          ref={titleRef}
          rows={1}
          value={title}
          readOnly={!canWrite}
          onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.nativeEvent.isComposing) return
            e.preventDefault()
            textarea.current?.focus()
          }}
          aria-label="Title"
          placeholder={canWrite ? "Title" : "Untitled"}
          className={cn(FIELD, TITLE)}
        />
      </div>
      <div className="relative flex-1 shrink-0">
        <div aria-hidden className={cn(COPY, TEXT)}>
          <LiveText
            view={view}
            fresh={fresh}
            people={people}
            textarea={textarea}
          />
          {"\u200b"}
        </div>
        <textarea
          ref={textarea}
          {...props}
          readOnly={!canWrite}
          aria-label="Text"
          placeholder={canWrite ? "Write something" : "Nothing here yet"}
          className={cn(FIELD, TEXT, SEE_THROUGH)}
        />
      </div>
    </div>
  )
}

// MARK: LiveText

interface Range {
  person: NotePresence
  start: number
  end: number
}

function LiveText({
  view,
  fresh,
  people,
  textarea,
}: {
  view: LiveView<ZernoNote>
  fresh: FreshWords[]
  people: NotePresence[]
  textarea: React.RefObject<HTMLTextAreaElement | null>
}) {
  const { text } = view
  const mine = useRef<HTMLSpanElement>(null)
  const caret = useCaret(textarea)
  const times = useRef(new Map<number /* Fresh words */, number>())

  const ranges: Range[] = []
  for (const person of people) {
    const { selection, device } = person
    if (!selection) continue
    const start = findPlace(view, selection.start, device)
    const end = findPlace(view, selection.end, device)
    if (start !== undefined && end !== undefined) {
      ranges.push({ person, start, end })
    }
  }

  const cuts = new Set([0, text.length])
  if (caret !== undefined) cuts.add(Math.min(caret, text.length))
  for (const { start, end } of [...ranges, ...fresh]) cuts.add(start).add(end)
  const positions = [...cuts].sort((a, b) => a - b)

  // One flat list with keys, so a letter that comes starts nothing again
  const shown: React.ReactNode[] = []
  for (const [i, position] of positions.entries()) {
    if (position === caret) shown.push(<span key="mine" ref={mine} />)
    for (const { person, end } of ranges) {
      if (end !== position) continue
      shown.push(
        <PersonCaret
          key={person.device}
          person={person}
          line={text.slice(0, position).split("\n").length}
          mine={mine}
        />
      )
    }

    const part = text.slice(position, positions[i + 1] ?? position)
    if (!part) continue
    const isIn = ({ start, end }: { start: number; end: number }) =>
      start <= position && position < end
    const selected = ranges.find(isIn)
    const words = fresh.findLast(isIn)
    let backgroundColor: string | undefined
    if (selected) backgroundColor = `${accountColor(selected.person.id)}40`

    if (words) {
      const person = people.find(({ device }) => device === words.device)
      shown.push(
        <FreshText
          key={`fresh-${words.id}-${position - words.start}`}
          words={words.id}
          times={times}
          color={person && accountColor(person.id)}
          style={{ backgroundColor }}
        >
          {part}
        </FreshText>
      )
    } else {
      shown.push(
        <span key={`text-${i}`} style={{ backgroundColor }}>
          {part}
        </span>
      )
    }
  }
  return shown
}

// MARK: FreshText

const FADE_MS = 1600

/** Comes half transparent in the color of who wrote it, and turns into text */
function FreshText({
  words,
  times,
  color = "currentColor",
  ...props
}: React.ComponentProps<"span"> & {
  words: number
  times: React.RefObject<Map<number, number>>
  color?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const firstColor = useRef(color)

  useLayoutEffect(() => {
    const now = performance.now()
    const started = times.current.get(words) ?? now
    times.current.set(words, started)
    // A caret in the middle splits the words, which go on from where they were
    if (now - started >= FADE_MS) return
    const faint = `color-mix(in oklab, ${firstColor.current} 35%, transparent)`
    const animation = ref.current!.animate(
      [{ color: faint }, { color: firstColor.current, offset: 0.35 }, {}],
      { duration: FADE_MS, easing: "ease-out" }
    )
    animation.currentTime = now - started
  }, [words, times])

  return <span ref={ref} {...props} />
}

/** Your caret in the textarea, `undefined` while it is not there */
function useCaret(textarea: React.RefObject<HTMLTextAreaElement | null>) {
  const [caret, setCaret] = useState<number>()
  const read = useCallback(() => {
    const element = textarea.current
    if (!element || document.activeElement !== element) setCaret(undefined)
    else setCaret(element.selectionEnd)
  }, [textarea])

  useEffect(() => {
    document.addEventListener("selectionchange", read)
    document.addEventListener("focusout", read)
    return () => {
      document.removeEventListener("selectionchange", read)
      document.removeEventListener("focusout", read)
    }
  }, [read])
  return caret
}

// MARK: PersonCaret

const GLIDE_MS = 100

function PersonCaret({
  person: { id, device },
  line,
  mine,
}: {
  person: NotePresence
  line: number
  mine: React.RefObject<HTMLSpanElement | null>
}) {
  const nameOf = useNames()
  const backgroundColor = accountColor(id)
  const name = useRef<HTMLSpanElement>(null)
  const anchor = useRef<HTMLSpanElement>(null)
  const glider = useRef<HTMLSpanElement>(null)
  const place = useRef<{ left: number; top: number }>(undefined)

  useLayoutEffect(() => {
    const { offsetLeft: left, offsetTop: top } = anchor.current!
    const before = place.current
    place.current = { left, top }
    // Glides along the line it types in
    if (!before || before.top !== top || before.left === left) return
    glider.current!.animate(
      [{ transform: `translateX(${before.left - left}px)` }, {}],
      { duration: GLIDE_MS, easing: "ease-out" }
    )
  })

  useLayoutEffect(() => {
    const element = name.current!
    element.style.translate = ""
    const { top, bottom, right } = element.getBoundingClientRect()
    // Near the right edge the name goes to the left of its caret
    const edge = element.closest("aside")!.getBoundingClientRect().right
    if (right > edge) element.style.translate = "-100%"
    // Never over the line that you are writing
    const own = mine.current?.getBoundingClientRect()
    const isOver = !!own && own.top < bottom && own.bottom > top
    element.style.visibility = isOver ? "hidden" : ""
  })

  return (
    <span ref={anchor} data-caret={device} className="relative">
      <span ref={glider} className="absolute inset-y-0 left-0">
        <span
          style={{ backgroundColor }}
          className="absolute -inset-y-0.5 -left-px w-0.5 rounded-full"
        />
        {/* Shown when they come to a line, not with every letter */}
        <span
          key={line}
          ref={name}
          data-name
          style={{ backgroundColor }}
          className="absolute bottom-full -left-px z-10 max-w-40 animate-out truncate rounded-sm px-1.5 text-xs leading-5 font-medium whitespace-nowrap text-black duration-300 fade-out-0 fill-mode-forwards [animation-delay:1.5s]"
        >
          {nameOf(id)}
        </span>
      </span>
    </span>
  )
}
