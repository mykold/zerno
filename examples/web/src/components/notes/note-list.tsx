import { useMemo, useState, useSyncExternalStore } from "react"
import {
  ArrowDownUpIcon,
  Columns3Icon,
  NotebookPenIcon,
  ListTodoIcon,
  PlusIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react"
import { toast } from "sonner"
import type { AutomergeUrl } from "zerno-core"
import { useDocuments, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { EmojiText } from "@/components/emoji"
import { AccountAvatar } from "@/components/account-avatar"
import { NoteIcon } from "@/components/notes/note-icon"
import { NoteMenu } from "@/components/notes/note-menu"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Input } from "@/components/ui/input"
import { NewsBadge } from "@/components/unread-badge"
import type { NotePresence } from "@/hooks/note-presence"
import { useMinute } from "@/hooks/browser"
import { useNotesView } from "@/hooks/navigation"
import { useNames } from "@/hooks/accounts"
import { useNoteNews } from "@/hooks/notes"
import {
  lastTouch,
  type NoteTouch,
  newBoard,
  noteSummary,
  noteText,
  removedNotes,
  type ChannelContent,
  type ZernoChannel,
  type ZernoNote,
  type ZernoNoteInfo,
} from "@/service"
import {
  changeSettings,
  onSettingsChange,
  settings,
  type NotesSort,
} from "@/settings"
import { formatAge, formatDateTime, formatShort } from "@/utilities"

const SORTS: Record<NotesSort, string> = {
  edited: "Last edited",
  created: "Created",
  title: "Title",
}

interface Entry {
  noteUrl: AutomergeUrl
  info: ZernoNoteInfo
  note?: ZernoNote /* Until it has loaded */
  touch: NoteTouch
}

function compare(a: Entry, b: Entry, sort: NotesSort): number {
  if (!!a.info.pinned !== !!b.info.pinned) return a.info.pinned ? -1 : 1
  switch (sort) {
    case "edited":
      // Edits are timed in whole seconds
      return b.touch.time - a.touch.time || b.info.created - a.info.created
    case "created":
      return b.info.created - a.info.created
    case "title":
      return (a.note?.title ?? "").localeCompare(b.note?.title ?? "")
  }
}

interface Section {
  label: string
  entries: Entry[]
}

/** The entries come sorted, so those of one section are next to each other */
function toSections(entries: Entry[], sort: NotesSort): Section[] {
  const sections: Section[] = []
  for (const entry of entries) {
    let label = ""
    if (entry.info.pinned) label = "Pinned"
    else if (sort !== "title") label = formatAge(shownTouch(entry, sort).time)
    const last = sections.at(-1)
    if (last?.label === label) last.entries.push(entry)
    else sections.push({ label, entries: [entry] })
  }
  return sections
}

function shownTouch({ info, touch }: Entry, sort: NotesSort): NoteTouch {
  return sort === "created" ? lastTouch(info) : touch
}

export interface NoteListProps {
  channel: DocHandle<ZernoChannel>
  notes: ChannelContent["notes"]
  canWrite: boolean
  people: NotePresence[]
}

export function NoteList({ channel, notes, canWrite, people }: NoteListProps) {
  const { service, account } = useAppContext()
  const { open, close } = useNotesView()
  const sort = useSyncExternalStore(onSettingsChange, () => settings.notesSort)
  const [query, setQuery] = useState("")
  const [isCreating, setIsCreating] = useState(false)

  const noteUrls = useMemo(() => {
    const noteUrls = Object.keys(notes) as AutomergeUrl[]
    // Events are in the chat, and the next one is over it
    return noteUrls.filter(
      (noteUrl) => !notes[noteUrl].removed && notes[noteUrl].kind !== "event"
    )
  }, [notes])
  const deletedCount = removedNotes(notes).length
  const [docs] = useDocuments<ZernoNote>(noteUrls, { suspense: false })
  const entries = useMemo(() => {
    const entries: Entry[] = []
    for (const noteUrl of noteUrls) {
      const info = notes[noteUrl]
      const note = docs.get(noteUrl)
      entries.push({ noteUrl, info, note, touch: lastTouch(info, note) })
    }
    return entries.sort((a, b) => compare(a, b, sort))
  }, [noteUrls, notes, docs, sort])

  const wanted = query.trim().toLowerCase()
  const found = entries.filter(({ note }) => {
    if (!wanted) return true
    if (!note) return false
    return noteText(note).toLowerCase().includes(wanted)
  })

  useMinute()
  const sections = toSections(found, sort)

  const create = async (note?: ZernoNote) => {
    setIsCreating(true)
    try {
      open(await service.notes.create({ channel, author: account, note }))
    } catch (e) {
      setIsCreating(false)
      toast.error(`Could not create a ${note ? "board" : "note"}`, {
        description: (e as Error).message,
      })
    }
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b pr-2 pl-4">
        <h2 className="flex-1 text-base font-semibold">Pages</h2>
        {entries.length > 1 && <SortMenu sort={sort} />}
        {canWrite && entries.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="New"
                disabled={isCreating}
              >
                <PlusIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-40">
              <DropdownMenuItem onSelect={() => create()}>
                <NotebookPenIcon />
                Note
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => create(newBoard())}>
                <Columns3Icon />
                Kanban board
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close pages"
          onClick={close}
        >
          <XIcon />
        </Button>
      </header>
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No pages yet</EmptyTitle>
            <EmptyDescription>
              Notes and kanban boards that the channel writes together.
            </EmptyDescription>
          </EmptyHeader>
          {canWrite && (
            <div className="flex gap-2">
              <Button size="sm" disabled={isCreating} onClick={() => create()}>
                New note
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={isCreating}
                onClick={() => create(newBoard())}
              >
                New kanban board
              </Button>
            </div>
          )}
        </Empty>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="sticky top-0 z-10 bg-background p-2">
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search pages"
              aria-label="Search pages"
              autoComplete="off"
            />
          </div>
          {sections.map(({ label, entries }) => (
            <section key={label} aria-label={label || undefined}>
              {label && (
                <h3 className="px-4 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                  {label}
                </h3>
              )}
              <ul className="px-2 pb-1">
                {entries.map((entry) => (
                  <NoteRow
                    key={entry.noteUrl}
                    channel={channel}
                    entry={entry}
                    sort={sort}
                    canWrite={canWrite}
                    people={people.filter(
                      (person) => person.noteUrl === entry.noteUrl
                    )}
                  />
                ))}
              </ul>
            </section>
          ))}
          {found.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              No pages found
            </p>
          )}
        </div>
      )}
      {deletedCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="m-2 shrink-0 justify-start text-muted-foreground"
          onClick={() => open("deleted")}
        >
          <Trash2Icon />
          Recently deleted
          <span className="ml-auto tabular-nums">{deletedCount}</span>
        </Button>
      )}
    </>
  )
}

// MARK: SortMenu

function SortMenu({ sort }: { sort: NotesSort }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={`Sort by: ${SORTS[sort]}`}
          className="text-muted-foreground"
        >
          <ArrowDownUpIcon />
          {SORTS[sort]}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup
          value={sort}
          onValueChange={(sort) =>
            changeSettings({ notesSort: sort as NotesSort })
          }
        >
          {Object.entries(SORTS).map(([sort, label]) => (
            <DropdownMenuRadioItem key={sort} value={sort}>
              {label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

// MARK: NoteRow

function NoteRow({
  channel,
  entry,
  sort,
  canWrite,
  people,
}: {
  channel: DocHandle<ZernoChannel>
  entry: Entry
  sort: NotesSort
  canWrite: boolean
  people: NotePresence[]
}) {
  const { noteUrl, info, note, touch } = entry
  const { account } = useAppContext()
  const { open } = useNotesView()
  const nameOf = useNames()
  const news = useNoteNews(channel.url)({ noteUrl, info, touch })
  const here = new Set(people.map((person) => person.id))
  const { done, tasks } = noteSummary(note ?? { title: "", text: "" })
  const { what, author, time } = shownTouch(entry, sort)

  let title = "Loading"
  if (note) title = note.title || "Untitled"

  return (
    <li className="group/note relative">
      <button
        type="button"
        onClick={() => open(noteUrl)}
        className="flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg pr-11 pl-2 text-left text-sm outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50 pointer-coarse:h-11"
      >
        <span className="text-muted-foreground [&_svg]:size-4">
          {!info.kind && tasks > 0 ? (
            <ListTodoIcon />
          ) : (
            <NoteIcon kind={info.kind} />
          )}
        </span>
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate font-medium">
            <EmojiText text={title} />
          </span>
          {news && <NewsBadge news={news} />}
          {[...here].slice(0, 3).map((id) => (
            <span key={id} title={`${nameOf(id)} is here`} className="shrink-0">
              <AccountAvatar id={id} className="size-5" />
              <span className="sr-only">{nameOf(id)} is here</span>
            </span>
          ))}
        </span>
        {tasks > 0 && (
          <span
            title={`${done} of ${tasks} done`}
            className="shrink-0 text-xs text-muted-foreground tabular-nums"
          >
            {done}/{tasks}
          </span>
        )}
        {author !== account && !here.has(author) && (
          <span title={`${what} by ${nameOf(author)}`} className="shrink-0">
            <AccountAvatar id={author} className="size-5" />
            <span className="sr-only">
              {what} by {nameOf(author)}
            </span>
          </span>
        )}
        <time
          dateTime={new Date(time).toISOString()}
          title={`${what} ${formatDateTime(time)}`}
          className="min-w-11 shrink-0 text-right text-xs text-muted-foreground tabular-nums"
        >
          {formatShort(time)}
        </time>
      </button>
      {note && (
        <NoteMenu
          channel={channel}
          noteUrl={noteUrl}
          info={info}
          note={note}
          canWrite={canWrite}
          className="absolute top-1/2 right-2 -translate-y-1/2 text-muted-foreground opacity-0 group-hover/note:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
        />
      )}
    </li>
  )
}
