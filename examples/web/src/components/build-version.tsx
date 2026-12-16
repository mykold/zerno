import { cn } from "cn"

import { formatDateTime } from "@/utilities"

export function BuildVersion({ className }: { className?: string }) {
  const version = import.meta.env.BUILD_VERSION
  const repoUrl = import.meta.env.REPO_URL
  const date = new Date(import.meta.env.BUILD_DATE)
  const utcString = date.toISOString().replace("T", " ").slice(0, 19) + " UTC"

  let versionNode = <span className="text-muted-foreground">{version}</span>
  if (repoUrl && !version.endsWith("-dirty")) {
    versionNode = (
      <a
        href={`${repoUrl}/tree/${version}`}
        target="_blank"
        rel="noreferrer"
        className="text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline"
      >
        {version}
      </a>
    )
  }

  return (
    <p
      className={cn(
        "min-w-0 truncate text-xs text-muted-foreground/60 tabular-nums select-text",
        className
      )}
    >
      Version {versionNode} from{" "}
      <time
        dateTime={date.toISOString()}
        title={utcString}
        className="text-muted-foreground"
      >
        {formatDateTime(import.meta.env.BUILD_DATE)}
      </time>
    </p>
  )
}
