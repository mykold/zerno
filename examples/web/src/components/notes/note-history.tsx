import { useMemo, useState } from "react"
import { updateText } from "@automerge/automerge-repo"
import { RotateCcwIcon } from "lucide-react"
import { toast } from "sonner"
import type { DocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { ContactLabel } from "@/components/identifier"
import { IdentityAvatar } from "@/components/identity-avatar"
import { Button } from "@/components/ui/button"
import { Slider } from "@/components/ui/slider"
import {
  noteAt,
  noteChanges,
  noteVersions,
  type NotePart,
  type ZernoNote,
} from "@/service"
import { formatDateTime } from "@/utilities"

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
  const { account } = useAppContext()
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
      text: noteChanges(doc, "text", before, version.heads),
    }
  }, [doc, versions, index])

  if (!version || !changes) {
    return <p className="p-6 text-sm text-muted-foreground">No changes yet</p>
  }

  const restore = async () => {
    try {
      const { title, text } = noteAt(doc, version.heads)
      await note.change(
        (d) => {
          updateText(d, ["title"], title)
          updateText(d, ["text"], text)
        },
        { message: account }
      )
      onRestore()
    } catch (e) {
      toast.error("Could not restore the note", {
        description: (e as Error).message,
      })
    }
  }

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6 wrap-break-word whitespace-pre-wrap">
        <div className="pt-6 pb-1 text-xl leading-8 font-semibold">
          <Parts parts={changes.title} />
        </div>
        <div className="pt-5 text-base leading-7">
          <Parts parts={changes.text} />
        </div>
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
            <IdentityAvatar id={version.author} className="size-8" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate">
              {version.author ? (
                <ContactLabel id={version.author} />
              ) : (
                "Someone"
              )}
            </p>
            <p className="truncate text-xs text-muted-foreground">
              {formatDateTime(version.time)}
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
