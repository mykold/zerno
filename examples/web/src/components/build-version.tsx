import { cn } from "cn"

import { desktop } from "@/lib/desktop"
import { formatDateTime } from "@/utilities"

/** Which build this is, and which one the desktop app around it */
export function BuildVersion({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "min-w-0 text-xs text-muted-foreground/60 tabular-nums select-text",
        className
      )}
    >
      <Build
        label="Version"
        commit={import.meta.env.BUILD_VERSION}
        date={import.meta.env.BUILD_DATE}
      />
      {desktop.build && <Build label="Desktop app" {...desktop.build} />}
    </div>
  )
}

interface BuildProps {
  label: string
  commit: string
  date: number | null
}

function Build({ label, commit, date }: BuildProps) {
  const repoUrl = import.meta.env.REPO_URL
  const isPublished = repoUrl && !commit.endsWith("-dirty") && date

  let commitNode = <span className="text-muted-foreground">{commit}</span>
  if (isPublished) {
    commitNode = (
      <a
        href={`${repoUrl}/tree/${commit}`}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
      >
        {commit}
      </a>
    )
  }

  return (
    <p className="truncate">
      {label} {commitNode}
      {date && <BuildDate date={date} />}
    </p>
  )
}

function BuildDate({ date }: { date: number }) {
  const iso = new Date(date).toISOString()
  return (
    <>
      {" "}
      from{" "}
      <time
        dateTime={iso}
        title={`${iso.replace("T", " ").slice(0, 19)} UTC`}
        className="text-muted-foreground"
      >
        {formatDateTime(date)}
      </time>
    </>
  )
}
