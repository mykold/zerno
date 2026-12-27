import { FileIcon, XIcon } from "lucide-react"

import { UnsentPicture } from "@/components/stickers/sticker"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { UnsentSticker } from "@/hooks/stickers"
import { fileUrl } from "@/lib/file-url"
import type { ZernoUnsentFile } from "@/service"
import { formatSize } from "@/utilities"
import { UnsentVoice } from "./unsent-voice"

export interface UnsentFilesProps {
  sticker: UnsentSticker | undefined
  files: ZernoUnsentFile[]
  /** Picked files that are still being shrunk */
  preparingCount: number
  /** The one whose text is made at once */
  checkedId: string | undefined
  onChange: (file: ZernoUnsentFile) => void
  onRemove: (id: string) => void
  onRemoveSticker: () => void
}

export function UnsentFiles({
  sticker,
  files,
  preparingCount,
  checkedId,
  onChange,
  onRemove,
  onRemoveSticker,
}: UnsentFilesProps) {
  if (!sticker && files.length === 0 && preparingCount === 0) return null
  return (
    <ul
      aria-label="Files to send"
      className="scrollbar-none flex gap-2 overflow-x-auto px-2 pt-2"
    >
      {sticker && (
        <li className="relative size-20 shrink-0">
          <UnsentPicture picture={sticker.picture} />
          <RemoveButton label="Remove sticker" onClick={onRemoveSticker} />
        </li>
      )}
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
          <RemoveButton
            label={`Remove ${file.name}`}
            onClick={() => onRemove(file.id)}
          />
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

// MARK: Its parts

interface RemoveButtonProps {
  label: string
  onClick: () => void
}

function RemoveButton({ label, onClick }: RemoveButtonProps) {
  return (
    <Button
      type="button"
      variant="secondary"
      size="icon-xs"
      aria-label={label}
      onClick={onClick}
      className="absolute top-1 right-1 size-5 rounded-full shadow-sm pointer-coarse:size-6"
    >
      <XIcon className="size-3" />
    </Button>
  )
}
