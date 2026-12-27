import { lazy, Suspense, useState } from "react"
import { ChevronLeftIcon, HistoryIcon, XIcon } from "lucide-react"
import type { AutomergeUrl } from "zerno-core"
import { useDocHandle, useDocument, type DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountAvatar } from "@/components/account-avatar"
import { BoardView } from "@/components/boards/board-view"
import { EventCard } from "@/components/events/event-card"
import { Happened } from "@/components/happened"
import { NoteHistory } from "@/components/notes/note-history"
import { NoteMenu } from "@/components/notes/note-menu"
import { Button } from "@/components/ui/button"
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty"
import { Skeleton } from "@/components/ui/skeleton"
import { Toggle } from "@/components/ui/toggle"
import type { LiveState } from "@/hooks/live-text"
import type { NotePresence } from "@/hooks/note-presence"
import { useNotesView } from "@/hooks/navigation"
import { useNames } from "@/hooks/accounts"
import { useReadNote } from "@/hooks/notes"
import {
  isBoard,
  lastTouch,
  type ZernoBoard,
  type ZernoChannel,
  type ZernoNote,
  type ZernoNoteInfo,
} from "@/service"
import { accountColor } from "@/utilities"

const NoteEditor = lazy(() => import("@/components/notes/note-editor"))

export interface NoteViewProps {
  channel: DocHandle<ZernoChannel>
  noteUrl: AutomergeUrl
  /** `undefined` for a note that is not in the channel */
  info: ZernoNoteInfo | undefined
  canWrite: boolean
  people: NotePresence[]
  onShare: (state: LiveState) => void
}

export function NoteView({
  channel,
  noteUrl,
  info,
  canWrite,
  people,
  onShare,
}: NoteViewProps) {
  const { service } = useAppContext()
  const { open, close } = useNotesView()
  const note = useDocHandle<ZernoNote>(noteUrl, { suspense: false })
  const [doc] = useDocument<ZernoNote>(noteUrl, { suspense: false })
  const [isHistory, setIsHistory] = useState(false)
  const what = info?.kind ?? "note"
  useReadNote({ channelUrl: channel.url, noteUrl, info, note: doc })

  const renderContent = () => {
    if (!info || info.removed) {
      return (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>This {what} was deleted</EmptyTitle>
            <EmptyDescription>It is no longer in the channel.</EmptyDescription>
          </EmptyHeader>
          {canWrite && info && (
            <Button
              size="sm"
              onClick={() => service.notes.bringBack({ channel, noteUrl })}
            >
              Bring back
            </Button>
          )}
        </Empty>
      )
    }
    if (!note || !doc) return <Loading />
    if (info.when) {
      return (
        <div className="flex-1 overflow-y-auto p-4">
          <EventCard
            channelUrl={channel.url}
            eventUrl={noteUrl}
            info={info}
            when={info.when}
          />
        </div>
      )
    }
    if (isBoard(doc)) {
      return (
        <BoardView
          key={noteUrl}
          channel={channel}
          board={note as DocHandle<ZernoBoard>}
          doc={doc}
          canWrite={canWrite}
        />
      )
    }
    if (isHistory) {
      return (
        <NoteHistory
          note={note}
          doc={doc}
          canWrite={canWrite}
          onRestore={() => setIsHistory(false)}
        />
      )
    }
    return (
      <>
        <Suspense fallback={<Loading />}>
          <NoteEditor
            key={noteUrl}
            note={note}
            doc={doc}
            canWrite={canWrite}
            people={people}
            onShare={onShare}
          />
        </Suspense>
        <Details info={info} note={doc} />
      </>
    )
  }

  return (
    <>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        {what === "event" ? (
          <h2 className="px-2 text-base font-semibold">Event</h2>
        ) : (
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => open("list")}
          >
            <ChevronLeftIcon />
            All notes
          </Button>
        )}
        <div className="flex min-w-0 flex-1 justify-end px-1">
          <People people={people} />
        </div>
        {info && !info.removed && doc && what !== "event" && (
          <>
            {what === "note" && (
              <Toggle
                size="sm"
                aria-label="History"
                pressed={isHistory}
                onPressedChange={setIsHistory}
              >
                <HistoryIcon />
              </Toggle>
            )}
            <NoteMenu
              channel={channel}
              noteUrl={noteUrl}
              info={info}
              note={doc}
              canWrite={canWrite}
            />
          </>
        )}
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={what === "event" ? "Close event" : "Close notes"}
          onClick={close}
        >
          <XIcon />
        </Button>
      </header>
      {renderContent()}
    </>
  )
}

function Loading() {
  return (
    <div className="flex flex-1 flex-col gap-4 p-6">
      <Skeleton className="h-7 w-1/2" />
      <Skeleton className="h-24" />
    </div>
  )
}

// MARK: People

/** Pressing someone goes to where they are in the text */
function People({ people }: { people: NotePresence[] }) {
  const nameOf = useNames()
  const unique = new Map(people.map((person) => [person.id, person]))

  const show = ({ device }: NotePresence) => {
    const caret = document.querySelector(`[data-caret="${device}"]`)
    if (!caret) return
    caret.scrollIntoView({ block: "center", behavior: "smooth" })
    caret
      .querySelector("[data-name]")
      ?.animate([{ opacity: 1 }, { opacity: 1, offset: 0.9 }, { opacity: 0 }], {
        duration: 2500,
      })
  }

  return (
    <div className="flex -space-x-1">
      {[...unique.values()].slice(0, 5).map((person) => (
        <button
          key={person.id}
          type="button"
          title={nameOf(person.id)}
          aria-label={`Go to ${nameOf(person.id)}`}
          onClick={() => show(person)}
          style={{ borderColor: accountColor(person.id) }}
          className="cursor-pointer rounded-full border-2 bg-background outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <AccountAvatar id={person.id} className="size-6" />
        </button>
      ))}
    </div>
  )
}

// MARK: Details

function Details({ info, note }: { info: ZernoNoteInfo; note: ZernoNote }) {
  const words = note.text.match(/\S+/g)?.length ?? 0
  const touch = lastTouch(info, note)

  return (
    <footer className="flex shrink-0 items-end gap-3 border-t px-4 py-2 text-xs text-muted-foreground">
      <div className="min-w-0 flex-1">
        {touch.what === "Edited" && (
          <p className="truncate">
            <Happened what="Edited" at={touch.time} by={touch.author} />
          </p>
        )}
        <p className="truncate">
          <Happened what="Created" at={info.created} by={info.author} />
        </p>
      </div>
      <span className="shrink-0 tabular-nums">
        <span className="text-foreground">{words}</span>{" "}
        {words === 1 ? "word" : "words"}
      </span>
    </footer>
  )
}
