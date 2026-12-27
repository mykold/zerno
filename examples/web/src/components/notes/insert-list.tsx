import { useImperativeHandle, useMemo, useState, type Ref } from "react"
import {
  CalendarPlusIcon,
  Columns3Icon,
  FileIcon,
  ImageIcon,
  ListTodoIcon,
  NotebookPenIcon,
  type LucideIcon,
} from "lucide-react"
import type { AutomergeUrl } from "zerno-core"
import { useDocuments } from "zerno-react"

import { EmojiText } from "@/components/emoji"
import { NoteIcon } from "@/components/notes/note-icon"
import {
  lastTouch,
  noteSummary,
  type ChannelContent,
  type NoteKind,
  type ZernoNote,
} from "@/service"
import { cn } from "cn"

// Typing finds the rest
const SHOWN = 20

const KINDS: Record<NoteKind, string> = {
  note: "Note",
  board: "Kanban",
  event: "Event",
}

/** What was picked: a note that is there, or something new */
export type Insert =
  | { noteUrl: AutomergeUrl }
  | { create: "photo" | "file" | "note" | "board" | "event"; title: string }

const NEW: {
  create: Extract<Insert, { create: string }>["create"]
  label: string
  icon: LucideIcon
  /** What is typed becomes its title */
  hasTitle?: boolean
}[] = [
  { create: "photo", label: "Photo", icon: ImageIcon },
  { create: "file", label: "File", icon: FileIcon },
  { create: "note", label: "New note", icon: NotebookPenIcon, hasTitle: true },
  {
    create: "board",
    label: "New kanban board",
    icon: Columns3Icon,
    hasTitle: true,
  },
  { create: "event", label: "New event", icon: CalendarPlusIcon },
]

export interface InsertSource {
  notes: ChannelContent["notes"]
  /** The note that it goes into */
  noteUrl: AutomergeUrl
}

export interface InsertListProps extends InsertSource {
  query: string
  onInsert: (what: Insert) => void
  /** `false` when the key does nothing here */
  ref?: Ref<(key: string) => boolean>
  className?: string
}

interface Found {
  url: AutomergeUrl
  note: ZernoNote
  time: number /* ms */
  kind: NoteKind
}

/** What can go into the text of a note: something new, or what the channel has */
export function InsertList({
  notes,
  noteUrl,
  query,
  onInsert,
  ref,
  className,
}: InsertListProps) {
  const noteUrls = useMemo(() => {
    const noteUrls = Object.keys(notes) as AutomergeUrl[]
    return noteUrls.filter((url) => url !== noteUrl && !notes[url].removed)
  }, [notes, noteUrl])
  const [docs] = useDocuments<ZernoNote>(noteUrls, { suspense: false })

  const found = useMemo(() => {
    const wanted = query.toLowerCase()
    const found: Found[] = []
    for (const url of noteUrls) {
      const note = docs.get(url)
      if (!note?.title.toLowerCase().includes(wanted)) continue
      const { time } = lastTouch(notes[url], note)
      found.push({ url, note, time, kind: notes[url].kind ?? "note" })
    }
    return found.sort((a, b) => b.time - a.time).slice(0, SHOWN)
  }, [noteUrls, notes, docs, query])

  // Without a search the new ones are first, or they are far below the notes
  const isFound = (label: string) =>
    label.toLowerCase().includes(query.toLowerCase())
  const added = NEW.filter(({ label, hasTitle }) => hasTitle || isFound(label))
  const isKnown = found.length > 0 || added.some(({ label }) => isFound(label))
  const isSearch = query !== ""
  const start = isSearch ? found.length : 0
  const notesStart = isSearch ? 0 : added.length
  const count = found.length + added.length

  // Enter goes on with the text when nothing is found, it may be just a `/`
  let first = isKnown ? 0 : -1
  if (query && found.length === 0 && isKnown) {
    first = added.findIndex(({ label }) => isFound(label))
  }
  const [active, setActive] = useState({ query, index: first })
  const index = active.query === query ? active.index : first

  const pick = (index: number) => {
    const note = found[index - notesStart]
    if (note) onInsert({ noteUrl: note.url })
    else onInsert({ create: added[index - start].create, title: query })
  }

  useImperativeHandle(ref, () => (key: string) => {
    switch (key) {
      case "ArrowDown":
        setActive({ query, index: (index + 1) % count })
        return true
      case "ArrowUp":
        setActive({ query, index: (Math.max(index, 0) - 1 + count) % count })
        return true
      case "Enter":
      case "Tab":
        if (index < 0) return false
        pick(index)
        return true
    }
    return false
  })

  const option = (i: number) => ({
    role: "option",
    "aria-selected": i === index,
    ref: (element: HTMLElement | null) => {
      if (i === index) element?.scrollIntoView({ block: "nearest" })
    },
    // Keeps focus in the text
    onPointerDown: (e: React.PointerEvent) => e.preventDefault(),
    onPointerMove: () => {
      if (i !== index) setActive({ query, index: i })
    },
    onClick: () => pick(i),
    className: cn(
      "flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm",
      "aria-selected:bg-accent aria-selected:text-accent-foreground",
      "pointer-coarse:min-h-11 pointer-coarse:gap-3 pointer-coarse:px-3 pointer-coarse:text-base",
      "[&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground pointer-coarse:[&_svg]:size-5"
    ),
  })

  const notesPart = found.map(({ url, note, kind }, i) => (
    <li key={url} {...option(notesStart + i)}>
      {kind === "note" && noteSummary(note).tasks > 0 ? (
        <ListTodoIcon />
      ) : (
        <NoteIcon kind={kind} />
      )}
      <span className="min-w-0 flex-1 truncate">
        <EmojiText text={note.title || "Untitled"} />
      </span>
      <span className="text-xs text-muted-foreground">{KINDS[kind]}</span>
    </li>
  ))
  const newPart = added.map(({ create, label, icon: Icon, hasTitle }, i) => (
    <li key={create} {...option(start + i)}>
      <Icon />
      <span className="min-w-0 truncate">
        {hasTitle && query ? `${label} "${query}"` : label}
      </span>
    </li>
  ))
  const divider = found.length > 0 && (
    <li role="separator" className="my-1 h-px bg-border" />
  )

  return (
    <ul
      role="listbox"
      aria-label="Insert"
      className={cn(
        "overflow-x-hidden overflow-y-auto overscroll-contain",
        className
      )}
    >
      {isSearch && notesPart}
      {isSearch && divider}
      {newPart}
      {!isSearch && divider}
      {!isSearch && notesPart}
    </ul>
  )
}
