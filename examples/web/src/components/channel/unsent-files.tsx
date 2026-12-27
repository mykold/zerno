import { FileIcon, XIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { fileUrl } from "@/lib/file-url"
import type { ZernoUnsentFile } from "@/service"
import { formatSize } from "@/utilities"
import { UnsentVoice } from "./unsent-voice"

export interface UnsentFilesProps {
  files: ZernoUnsentFile[]
  /** Picked files that are still being shrunk */
  preparingCount: number
  /** The one whose text is made at once */
  checkedId: string | undefined
  onChange: (file: ZernoUnsentFile) => void
  onRemove: (id: string) => void
}

export function UnsentFiles({
  files,
  preparingCount,
  checkedId,
  onChange,
  onRemove,
}: UnsentFilesProps) {
  if (files.length === 0 && preparingCount === 0) return null
  return (
    <ul
      aria-label="Files to send"
      className="scrollbar-none flex gap-2 overflow-x-auto px-2 pt-2"
    >
      {files.map((file) => (
        <li key={file.id} className="relative shrink-0">
          {file.photo ? (
            <img
              src={fileUrl(file.id, [file.bytes], file.type)}
              alt={file.name}
              className="size-16 rounded-lg object-cover"
            />
          ) : file.voice ? (
            <UnsentVoice
              file={file}
              voice={file.voice}
              isChecked={file.id === checkedId}
              onChange={onChange}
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
            onClick={() => onRemove(file.id)}
            className="absolute top-1 right-1 size-5 rounded-full shadow-sm pointer-coarse:size-6"
          >
            <XIcon className="size-3" />
          </Button>
        </li>
      ))}
      {Array.from({ length: preparingCount }, (_, i) => (
        <li key={i}>
          <Skeleton className="size-16 rounded-lg" />
        </li>
      ))}
    </ul>
  )
}
