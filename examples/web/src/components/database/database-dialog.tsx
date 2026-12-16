import { useState } from "react"
import { ArrowLeftIcon, RefreshCwIcon } from "lucide-react"
import { toast } from "sonner"

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { EmojiText } from "@/components/emoji"
import { useDatabase } from "@/hooks/use-database"
import type { DatabaseEntry, DatabaseGroup } from "@/service"
import { cn } from "cn"
import { DatabaseMap } from "./database-map"
import { EntryIcon, EntryName } from "./entry"
import { EntryDetails } from "./entry-details"
import { Size, SpaceBar, SpaceLegend } from "./space"

/** Where you are: everything, a group, or an entry of a group */
type Path = [] | [groupId: string] | [groupId: string, entryId: string]

function parentOf(path: Path): Path {
  if (path.length === 2) return [path[0]]
  return []
}

interface PathProps {
  path: Path
  onPathChange: (path: Path) => void
}

export function DatabaseDialog({ children }: { children: React.ReactNode }) {
  const [path, setPath] = useState<Path>([])

  return (
    <Dialog onOpenChange={(open) => open && setPath([])}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent
        className="flex h-[min(46rem,calc(100dvh-2rem))] flex-col gap-3 sm:max-w-[min(68rem,calc(100%-2rem))]"
        onEscapeKeyDown={(e) => {
          if (path.length === 0) return
          e.preventDefault()
          setPath(parentOf(path))
        }}
      >
        <Database path={path} onPathChange={setPath} />
      </DialogContent>
    </Dialog>
  )
}

// MARK: Database

function Database({ path, onPathChange }: PathProps) {
  const { groups, isReading, refresh } = useDatabase()

  let size = 0
  let count = 0
  for (const group of groups ?? []) {
    size += group.size
    for (const entry of group.entries) if (entry.kind !== "access") count++
  }

  return (
    <>
      <DialogHeader className="pr-18">
        <DialogTitle>Database</DialogTitle>
        <DialogDescription>
          {groups ? (
            <>
              <Size bytes={size} /> on this device in {count} documents
            </>
          ) : (
            "Reading what is stored on this device…"
          )}
        </DialogDescription>
      </DialogHeader>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Refresh"
            disabled={isReading}
            onClick={refresh}
            className="absolute top-3 right-11"
          >
            <RefreshCwIcon className={cn(isReading && "animate-spin")} />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom" className="text-xs">
          Refresh
        </TooltipContent>
      </Tooltip>
      {groups ? (
        <DatabaseBrowser
          groups={groups}
          total={size}
          path={path}
          onPathChange={onPathChange}
        />
      ) : (
        <Skeleton className="min-h-0 flex-1" />
      )}
    </>
  )
}

// MARK: DatabaseBrowser

interface DatabaseBrowserProps extends PathProps {
  groups: DatabaseGroup[]
  total: number /* bytes */
}

function DatabaseBrowser({
  groups,
  total,
  path,
  onPathChange,
}: DatabaseBrowserProps) {
  const [hoveredId, setHoveredId] = useState<string>()

  const group = groups.find((group) => group.id === path[0])
  const entry = group?.entries.find((entry) => entry.id === path[1])

  const go = (path: Path) => {
    onPathChange(path)
    setHoveredId(undefined)
  }

  const openEntry = (id: string) => {
    const owner = groups.find((group) =>
      group.entries.some((entry) => entry.id === id)
    )
    if (!owner) {
      toast.error("This document is not on this device")
      return
    }
    go([owner.id, id])
  }

  return (
    <>
      <PathBar group={group} entry={entry} path={path} onPathChange={go} />
      <div className="flex min-h-0 flex-1 flex-col gap-4 md:flex-row">
        <div className="flex min-h-0 flex-1 flex-col gap-2 max-md:max-h-[45%]">
          <div className="min-h-0 flex-1">
            <DatabaseMap
              groups={group ? [group] : groups}
              highlighted={hoveredId ?? entry?.id}
              onSelectGroup={(id) => go([id])}
              onSelectEntry={openEntry}
            />
          </div>
          <div className="flex flex-wrap justify-between gap-x-4 gap-y-1">
            <SpaceLegend />
            <p className="text-xs text-muted-foreground max-md:hidden">
              Small documents are drawn larger than they are
            </p>
          </div>
        </div>

        <ScrollArea className="-mr-3 min-h-0 max-md:flex-1 md:w-84">
          <div className="pr-3">
            {entry && <EntryDetails entry={entry} onOpen={openEntry} />}
            {!entry && group && (
              <ul>
                {group.entries.map((entry) => (
                  <Row
                    key={entry.id}
                    icon={<EntryIcon entry={entry} />}
                    name={<EntryName entry={entry} />}
                    used={entry.used}
                    size={entry.size}
                    total={group.size}
                    onClick={() => openEntry(entry.id)}
                    onHover={(isHovered) =>
                      setHoveredId(isHovered ? entry.id : undefined)
                    }
                  />
                ))}
              </ul>
            )}
            {!group && (
              <ul>
                {groups.map((group) => (
                  <Row
                    key={group.id}
                    name={<EmojiText text={group.name} />}
                    used={group.used}
                    size={group.size}
                    total={total}
                    onClick={() => go([group.id])}
                  />
                ))}
              </ul>
            )}
          </div>
        </ScrollArea>
      </div>
    </>
  )
}

// MARK: PathBar

interface PathBarProps extends PathProps {
  group: DatabaseGroup | undefined
  entry: DatabaseEntry | undefined
}

function PathBar({ group, entry, path, onPathChange }: PathBarProps) {
  return (
    <div className="flex items-center gap-3">
      <Button
        variant="outline"
        size="sm"
        disabled={!group}
        onClick={() => onPathChange(parentOf(path))}
      >
        <ArrowLeftIcon />
        Back
      </Button>
      <Breadcrumb className="min-w-0">
        <BreadcrumbList className="flex-nowrap">
          <Step onClick={group && (() => onPathChange([]))}>Everything</Step>
          {group && (
            <>
              <BreadcrumbSeparator />
              <Step onClick={entry && (() => onPathChange([group.id]))}>
                <EmojiText text={group.name} />
              </Step>
            </>
          )}
          {entry && (
            <>
              <BreadcrumbSeparator />
              <Step>
                <EntryName entry={entry} />
              </Step>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  )
}

interface StepProps {
  /** Left out for where you are now */
  onClick?: () => void
  children: React.ReactNode
}

function Step({ onClick, children }: StepProps) {
  return (
    <BreadcrumbItem className="min-w-0">
      {onClick ? (
        <BreadcrumbLink asChild>
          <button type="button" onClick={onClick} className="truncate">
            {children}
          </button>
        </BreadcrumbLink>
      ) : (
        <BreadcrumbPage className="truncate">{children}</BreadcrumbPage>
      )}
    </BreadcrumbItem>
  )
}

// MARK: Row

interface RowProps {
  icon?: React.ReactNode
  name: React.ReactNode
  used: number
  size: number
  total: number
  onClick: () => void
  onHover?: (isHovered: boolean) => void
}

function Row({ icon, name, used, size, total, onClick, onHover }: RowProps) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        onPointerEnter={() => onHover?.(true)}
        onPointerLeave={() => onHover?.(false)}
        onFocus={() => onHover?.(true)}
        onBlur={() => onHover?.(false)}
        className="grid w-full gap-1.5 rounded-md p-2 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted"
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon}
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <Size bytes={size} />
        </span>
        <SpaceBar used={used} size={size} total={total} />
      </button>
    </li>
  )
}
