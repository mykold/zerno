import { useEffect, useMemo, useState, useSyncExternalStore } from "react"
import {
  ArrowDownUpIcon,
  Columns3Icon,
  NotebookPenIcon,
  PinIcon,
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
import type { NotePresence } from "@/hooks/note-presence"
import { useNotesView } from "@/hooks/navigation"
import { useNames } from "@/hooks/accounts"
import {
  lastEdit,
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
import { formatAgo, formatDateTime } from "@/utilities"

const SORTS: Record<NotesSort, string> = {
  edited: "Last edited",
  created: "Created",
  title: "Title",
}

interface Entry {
  noteUrl: AutomergeUrl
  info: ZernoNoteInfo
  note?: ZernoNote /* Until it has loaded */
  edited: { author?: string; time: number }
}

function compare(a: Entry, b: Entry, sort: NotesSort): number {
  if (!!a.info.pinned !== !!b.info.pinned) return a.info.pinned ? -1 : 1
  switch (sort) {
    case "edited":
      // Edits are timed in whole seconds
      return b.edited.time - a.edited.time || b.info.created - a.info.created
    case "created":
      return b.info.created - a.info.created
    case "title":
      return (a.note?.title ?? "").localeCompare(b.note?.title ?? "")
  }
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
  useMinutes()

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
      const edited = (note && lastEdit(note)) ?? {
        author: info.author,
        time: info.created,
      }
      entries.push({ noteUrl, info, note, edited })
    }
    return entries.sort((a, b) => compare(a, b, sort))
  }, [noteUrls, notes, docs, sort])

  const wanted = query.trim().toLowerCase()
  const found = entries.filter(({ note }) => {
    if (!wanted) return true
    if (!note) return false
    return noteText(note).toLowerCase().includes(wanted)
  })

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
        <h2 className="flex-1 text-base font-semibold">Notes</h2>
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
            <DropdownMenuContent align="end" className="w-36">
              <DropdownMenuItem onSelect={() => create()}>
                <NotebookPenIcon />
                Note
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => create(newBoard())}>
                <Columns3Icon />
                Board
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Close notes"
          onClick={close}
        >
          <XIcon />
        </Button>
      </header>
      {entries.length === 0 ? (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No notes yet</EmptyTitle>
            <EmptyDescription>
              Plans, lists, drafts and task boards that the channel writes
              together.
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
                New board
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
              placeholder="Search notes"
              aria-label="Search notes"
              autoComplete="off"
            />
          </div>
          <ul className="px-2 pb-2">
            {found.map((entry) => (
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
          {found.length === 0 && (
            <p className="px-2 py-6 text-center text-sm text-muted-foreground">
              No notes found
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

/** Renders again every minute, so "5 min ago" stays true */
function useMinutes() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick((tick) => tick + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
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
  entry: { noteUrl, info, note, edited },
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
  const { account } = useAppContext()
  const { open } = useNotesView()
  const nameOf = useNames()
  const who = (id: string) => (id === account ? "you" : nameOf(id))
  const here = new Set(people.map((person) => person.id))
  let preview = note?.text.trim().slice(0, 200)
  if (note && info.kind === "board") {
    const { done, tasks } = noteSummary(note)
    preview = tasks > 0 ? `${done} of ${tasks} done` : "No cards yet"
  }

  let latest = `Edited ${formatAgo(edited.time)} by ${who(edited.author ?? info.author)}`
  if (sort === "created" || edited.time === info.created) {
    latest = `Created ${formatAgo(info.created)} by ${who(info.author)}`
  }

  let title = "Loading"
  if (note) title = note.title || "Untitled"

  return (
    <li className="group/note relative">
      <button
        type="button"
        onClick={() => open(noteUrl)}
        className="w-full cursor-pointer rounded-lg py-2 pr-11 pl-2 text-left outline-none hover:bg-muted/60 focus-visible:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <span className="flex items-center gap-1.5">
          {info.kind === "board" && (
            <Columns3Icon
              aria-label="Board"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          )}
          <span className="truncate text-sm font-medium">
            <EmojiText text={title} />
          </span>
          {info.pinned && (
            <PinIcon
              aria-label="Pinned"
              className="size-3.5 shrink-0 text-muted-foreground"
            />
          )}
          {[...here].slice(0, 3).map((id) => (
            <span key={id} title={`${nameOf(id)} is here`}>
              <AccountAvatar id={id} className="size-5" />
              <span className="sr-only">{nameOf(id)} is here</span>
            </span>
          ))}
        </span>
        {preview && (
          <span className="block truncate text-sm text-muted-foreground">
            <EmojiText text={preview} />
          </span>
        )}
        <span
          title={`Created ${formatDateTime(info.created)} by ${who(info.author)}`}
          className="mt-0.5 block truncate text-xs text-muted-foreground"
        >
          {latest}
        </span>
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
