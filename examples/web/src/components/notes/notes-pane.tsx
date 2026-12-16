import { useMemo, useState } from "react"
import { Power, type AutomergeUrl } from "zerno-core"
import { useDocHandle, usePower, type DocHandle } from "zerno-react"

import { NoteList } from "@/components/notes/note-list"
import { NoteView } from "@/components/notes/note-view"
import { useNotePeople } from "@/hooks/use-note-people"
import type { NotesView } from "@/hooks/use-notes-view"
import type { ZernoChannel } from "@/service"
import { changeSettings, settings } from "@/settings"

const MIN_WIDTH = 320
const MIN_CHAT_WIDTH = 352
const STEP = 32

export interface NotesPaneProps {
  channelUrl: AutomergeUrl
  channel: ZernoChannel
  view: NotesView
}

/** The notes of the channel next to its chat, or over it on a small screen */
export function NotesPane({ channelUrl, channel, view }: NotesPaneProps) {
  const [width, setWidth] = useState(settings.notesWidth)
  const handle = useDocHandle<ZernoChannel>(channelUrl, { suspense: false })

  return (
    <aside
      aria-label="Notes"
      style={{ "--notes-width": `${width}px` } as React.CSSProperties}
      className="absolute inset-0 z-20 flex min-w-0 flex-col bg-background @3xl/channel:relative @3xl/channel:inset-auto @3xl/channel:w-(--notes-width) @3xl/channel:max-w-[calc(100%-352px)] @3xl/channel:shrink-0 @3xl/channel:border-l"
    >
      <ResizeHandle width={width} setWidth={setWidth} />
      {handle && <Notes handle={handle} channel={channel} view={view} />}
    </aside>
  )
}

function Notes({
  handle,
  channel,
  view,
}: {
  handle: DocHandle<ZernoChannel>
  channel: ZernoChannel
  view: NotesView
}) {
  const canWrite = !!usePower(handle.url)?.atLeast(Power.edit())
  const note = view === "list" ? undefined : view
  const [people, share] = useNotePeople(handle, note, canWrite)
  const here = useMemo(
    () => people.filter((person) => person.note === note),
    [people, note]
  )

  if (!note) {
    return (
      <NoteList
        channel={handle}
        notes={channel.notes}
        canWrite={canWrite}
        people={people}
      />
    )
  }
  return (
    <NoteView
      key={note}
      channel={handle}
      url={note}
      info={channel.notes?.[note]}
      canWrite={canWrite}
      people={here}
      onShare={share}
    />
  )
}

// MARK: ResizeHandle

function ResizeHandle({
  width,
  setWidth,
}: {
  width: number
  setWidth: (width: number) => void
}) {
  const resize = (handle: HTMLElement, next: number) => {
    const { clientWidth } = handle.closest("aside")!.parentElement!
    const most = clientWidth - MIN_CHAT_WIDTH
    const width = Math.round(Math.max(MIN_WIDTH, Math.min(next, most)))
    setWidth(width)
    return width
  }

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const handle = e.currentTarget
    handle.setPointerCapture(e.pointerId)
    const { right } = handle.closest("aside")!.getBoundingClientRect()
    let last = width
    const onMove = (e: PointerEvent) => {
      last = resize(handle, right - e.clientX)
    }
    const onEnd = () => {
      handle.removeEventListener("pointermove", onMove)
      changeSettings({ notesWidth: last })
    }
    handle.addEventListener("pointermove", onMove)
    handle.addEventListener("lostpointercapture", onEnd, { once: true })
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    let step = 0
    if (e.key === "ArrowLeft") step = STEP
    if (e.key === "ArrowRight") step = -STEP
    if (step === 0) return
    e.preventDefault()
    changeSettings({ notesWidth: resize(e.currentTarget, width + step) })
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the notes"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      className="absolute inset-y-0 -left-1.5 z-10 hidden w-3 cursor-col-resize touch-none outline-none after:absolute after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2 after:transition-colors hover:after:bg-ring focus-visible:after:bg-ring active:after:bg-ring @3xl/channel:block"
    />
  )
}
