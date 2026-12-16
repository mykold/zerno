import type { AutomergeUrl } from "@automerge/automerge-repo"

import { EmojiText } from "@/components/emoji"
import { Skeleton } from "@/components/ui/skeleton"
import { useOpenedDocument } from "@/hooks/use-database"
import type { DatabaseEntry } from "@/service"
import { Size, SpaceBar, SpaceMark } from "./space"
import { ValueTree } from "./value-tree"

export interface EntryDetailsProps {
  entry: DatabaseEntry
  onOpen: (url: AutomergeUrl) => void
}

export function EntryDetails({ entry, onOpen }: EntryDetailsProps) {
  return (
    <div className="grid gap-5">
      <div className="grid gap-2">
        <Size bytes={entry.size} className="text-2xl font-medium" />
        <SpaceBar used={entry.used} size={entry.size} total={entry.size} />
        <dl className="grid gap-1 text-sm">
          <Fact name="In use" mark={<SpaceMark isUsed />}>
            <Size bytes={entry.used} />
          </Fact>
          <Fact
            name="History, deleted and encryption"
            mark={<SpaceMark isUsed={false} />}
          >
            <Size bytes={entry.size - entry.used} />
          </Fact>
        </dl>
      </div>
      {entry.kind === "files" && entry.files.length > 0 && (
        <Section title="Files">
          <dl className="grid gap-1 text-sm">
            {entry.files.map((file) => (
              <Fact key={file.id} name={<EmojiText text={file.name} />}>
                <Size bytes={file.size} />
              </Fact>
            ))}
          </dl>
        </Section>
      )}
      {entry.kind === "access" ? (
        <p className="text-sm text-muted-foreground">
          This is what keeps your messages private, so its contents are not
          shown.
        </p>
      ) : (
        <DocumentDetails key={entry.url} entry={entry} onOpen={onOpen} />
      )}
    </div>
  )
}

interface DocumentDetailsProps extends EntryDetailsProps {
  entry: Exclude<DatabaseEntry, { kind: "access" }>
}

function DocumentDetails({ entry, onOpen }: DocumentDetailsProps) {
  const document = useOpenedDocument(entry.url)

  if (document === undefined) return <Skeleton className="h-24" />
  if (document === null) {
    return (
      <p className="text-sm text-muted-foreground">
        This device has no key to read it.
      </p>
    )
  }
  return (
    <>
      <Section title="Document">
        <dl className="grid gap-1 text-sm">
          {entry.kind === "messages" && (
            <Fact name="Messages">{entry.count.toLocaleString("en")}</Fact>
          )}
          <Fact name="Changes in its history">
            {document.changes.toLocaleString("en")}
          </Fact>
          <Fact name="Stored in pieces">
            {entry.pieces.toLocaleString("en")}
          </Fact>
          <Fact name="Size without encryption">
            <Size bytes={document.decryptedSize} />
          </Fact>
        </dl>
      </Section>
      <Section title="Contents">
        <ValueTree value={document.content} onOpen={onOpen} />
      </Section>
    </>
  )
}

interface SectionProps {
  title: string
  children: React.ReactNode
}

function Section({ title, children }: SectionProps) {
  return (
    <section aria-label={title} className="grid gap-1.5">
      <h3 className="text-xs text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

interface FactProps {
  name: React.ReactNode
  mark?: React.ReactNode
  children: React.ReactNode
}

function Fact({ name, mark, children }: FactProps) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      {mark}
      <dt className="min-w-0 flex-1 truncate">{name}</dt>
      <dd className="shrink-0 font-mono tabular-nums">{children}</dd>
    </div>
  )
}
