import { lazy, Suspense, useMemo, useState } from "react"
import { RotateCcwIcon } from "lucide-react"
import { toast } from "sonner"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { AccountName } from "@/components/account-name"
import { AccountAvatar } from "@/components/account-avatar"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import { historyText } from "@/lib/note-history"
import {
  noteChanges,
  noteVersions,
  type NotePart,
  type ZernoNote,
} from "@/service"
import { formatTimestamp } from "@/utilities"

const NoteText = lazy(() => import("@/components/notes/note-text"))

export interface NoteHistoryProps {
  note: DocHandle<ZernoNote>
  doc: ZernoNote
  canWrite: boolean
  onRestore: () => void
}

export function NoteHistory({
  note,
  doc,
  canWrite,
  onRestore,
}: NoteHistoryProps) {
  const { account, service } = useAppContext()
  const versions = useMemo(() => noteVersions(doc), [doc])
  // The newest one until another is picked
  const [picked, setPicked] = useState<number>()
  const last = versions.length - 1
  const index = Math.min(picked ?? last, last)
  const version = versions[index]
  const changes = useMemo(() => {
    const version = versions[index]
    if (!version) return undefined
    const before = versions[index - 1]?.heads
    return {
      title: noteChanges(doc, "title", before, version.heads),
      text: historyText(noteChanges(doc, "text", before, version.heads)),
    }
  }, [doc, versions, index])

  if (!version || !changes) {
    return <p className="p-6 text-sm text-muted-foreground">No changes yet</p>
  }

  const restore = async () => {
    try {
      const { heads } = version
      await service.notes.restore({ note, heads, author: account })
      onRestore()
    } catch (e) {
      toast.error("Could not restore the note", {
        description: (e as Error).message,
      })
    }
  }

  const { date, time } = formatTimestamp(version.time)
  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="px-6 pt-6 pb-1 text-xl leading-8 font-semibold wrap-break-word whitespace-pre-wrap">
          <Parts parts={changes.title} />
        </div>
        <Suspense fallback={null}>
          <NoteText {...changes.text} />
        </Suspense>
      </div>
      <div className="flex shrink-0 flex-col gap-3 border-t px-4 py-3 text-sm">
        <div className="flex items-center gap-3">
          <Slider
            aria-label="Version"
            min={0}
            max={Math.max(last, 1)}
            disabled={last === 0}
            value={[last === 0 ? 1 : index]}
            onValueChange={([next]) =>
              setPicked(next === last ? undefined : next)
            }
          />
          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {index + 1} of {versions.length}
          </span>
        </div>
        <div className="flex h-8 items-center gap-2">
          {version.author && (
            <AccountAvatar id={version.author} className="size-8" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate">
              {version.author ? <AccountName id={version.author} /> : "Someone"}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {date ? `${date}, ${time}` : time}
            </p>
          </div>
          {canWrite && index < last && (
            <Button size="sm" variant="outline" onClick={restore}>
              <RotateCcwIcon />
              Restore
            </Button>
          )}
        </div>
      </div>
    </>
  )
}

function Parts({ parts }: { parts: NotePart[] }) {
  return parts.map((part, i) => {
    switch (part.kind) {
      case "same":
        return <span key={i}>{part.text}</span>
      case "added":
        return (
          <ins key={i} className="rounded-xs bg-online/20 no-underline">
            {part.text}
          </ins>
        )
      case "removed":
        return (
          <del key={i} className="text-muted-foreground">
            {part.text}
          </del>
        )
    }
  })
}
