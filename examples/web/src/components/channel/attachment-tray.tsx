import { FileIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { PendingFile } from "@/hooks/use-attachments"
import { formatSize, objectUrl } from "@/lib/attachments"

export interface AttachmentTrayProps {
  files: PendingFile[]
  preparing: number
  onRemove: (id: string) => void
}

export function AttachmentTray({
  files,
  preparing,
  onRemove,
}: AttachmentTrayProps) {
  if (files.length === 0 && preparing === 0) return null
  return (
    <ul
      aria-label="Files to send"
      className="scrollbar-none flex gap-2 overflow-x-auto px-2 pt-2"
    >
      {files.map(({ id, file }) => (
        <li key={id} className="relative shrink-0">
          {file.image ? (
            <img
              src={objectUrl(id, [file.bytes], file.type)}
              alt={file.name}
              className="size-16 rounded-lg object-cover"
            />
          ) : (
            <div className="flex h-16 w-44 items-center gap-2 rounded-lg bg-background/60 pr-7 pl-3 text-xs">
              <FileIcon className="size-5 shrink-0 text-muted-foreground" />
              <span className="grid min-w-0">
                <span className="truncate font-medium">{file.name}</span>
                <span className="text-muted-foreground">
                  {formatSize(file.bytes.length)}
                </span>
              </span>
            </div>
          )}
          <Button
            type="button"
            variant="secondary"
            size="icon-xs"
            aria-label={`Remove ${file.name}`}
            onClick={() => onRemove(id)}
            className="absolute top-1 right-1 size-5 rounded-full shadow-sm pointer-coarse:size-6"
          >
            <XIcon className="size-3" />
          </Button>
        </li>
      ))}
      {Array.from({ length: preparing }, (_, i) => (
        <li key={i}>
          <Skeleton className="size-16 rounded-lg" />
        </li>
      ))}
    </ul>
  )
}
