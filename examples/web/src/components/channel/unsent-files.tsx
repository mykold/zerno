import { useState } from "react"
import {
  FileIcon,
  PencilIcon,
  PlayIcon,
  StickerIcon,
  XIcon,
} from "lucide-react"

import { PictureEditor } from "@/components/picture-editor"
import { UnsentPicture } from "@/components/stickers/sticker"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import type { PreparingFile } from "@/hooks/files"
import type { UnsentSticker } from "@/hooks/stickers"
import { fileUrl } from "@/lib/file-url"
import { chooseMetadata, type UnsentFile } from "@/lib/metadata"
import type { PictureKind } from "@/lib/picture-edit"
import {
  unsentSize,
  type ZernoUnsentFile,
  type ZernoUnsentVideo,
} from "@/service"
import { formatDuration, formatSize } from "@/utilities"
import { cn } from "cn"
import { MetadataChoice } from "./metadata-choice"
import { UnsentVoice } from "./unsent-voice"

export interface UnsentFilesProps {
  sticker: UnsentSticker | undefined
  files: UnsentFile[]
  preparing: PreparingFile[]
  /** The one whose text is made at once */
  checkedId: string | undefined
  /** `id` when the changed one has another */
  onChange: (file: UnsentFile, id?: string) => void
  onMetadata: (file: UnsentFile, isKept: boolean) => void
  /** The photo becomes a sticker of the message */
  onSticker: (sticker: ZernoUnsentFile, photoId: string) => Promise<void>
  onRemove: (id: string) => void
  onRemoveSticker: () => void
}

export function UnsentFiles({
  sticker,
  files,
  preparing,
  checkedId,
  onChange,
  onMetadata,
  onSticker,
  onRemove,
  onRemoveSticker,
}: UnsentFilesProps) {
  const [editing, setEditing] = useState<Editing>()

  if (!sticker && files.length === 0 && preparing.length === 0) return null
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
            <UnsentPhoto
              file={file}
              onEdit={(kind) => setEditing({ file, kind })}
            />
          ) : file.video ? (
            <UnsentVideo name={file.name} video={file.video} />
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
                  {formatSize(unsentSize(file))}
                </span>
              </span>
            </div>
          )}
          {file.metadata && (
            <MetadataChoice
              name={file.name}
              metadata={file.metadata}
              isKept={file.keepsMetadata}
              onChange={(isKept) => onMetadata(file, isKept)}
              className={ROUND_MARK}
            />
          )}
          <RemoveButton
            label={`Remove ${file.name}`}
            onClick={() => onRemove(file.id)}
          />
        </li>
      ))}
      {preparing.map((file) => (
        <li key={file.id} className="relative shrink-0">
          <Preparing file={file} />
        </li>
      ))}
      {editing && (
        <PictureEditor
          file={editing.file}
          kind={editing.kind}
          onDone={async (made) => {
            const { id } = editing.file
            if (editing.kind === "sticker") {
              await onSticker(chooseMetadata(made, false), id)
            } else onChange(made, id)
          }}
          onClose={() => setEditing(undefined)}
        />
      )}
    </ul>
  )
}

// MARK: Its parts

interface Editing {
  file: UnsentFile
  kind: PictureKind
}

const ROUND_MARK =
  "pointer-events-none grid size-6 place-items-center rounded-full bg-black/60 text-white [&_svg]:size-3.5"

interface UnsentPhotoProps {
  file: UnsentFile
  onEdit: (kind: PictureKind) => void
}

function UnsentPhoto({ file, onEdit }: UnsentPhotoProps) {
  const photo = (
    <img
      src={fileUrl(file.id, [file.bytes], file.type)}
      alt={file.name}
      className="size-20 rounded-lg object-cover"
    />
  )
  // Only its first frame would stay
  if (file.type === "image/gif") return photo

  return (
    <>
      <button
        type="button"
        aria-label={`Edit ${file.name}`}
        title="Edit"
        onClick={() => onEdit("photo")}
        className="block cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {photo}
        <span className={cn("absolute bottom-1 left-1", ROUND_MARK)}>
          <PencilIcon />
        </span>
      </button>
      <button
        type="button"
        aria-label={`Make a sticker of ${file.name}`}
        title="Make a sticker"
        onClick={() => onEdit("sticker")}
        className="absolute right-0 bottom-0 cursor-pointer rounded-full p-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className={ROUND_MARK}>
          <StickerIcon />
        </span>
      </button>
    </>
  )
}

function Preparing({ file }: { file: PreparingFile }) {
  const { name, poster, percent, cancel } = file
  return (
    <>
      {poster ? (
        <img
          src={fileUrl(poster.id, [poster.bytes], poster.type)}
          alt={name}
          className="size-20 rounded-lg object-cover"
        />
      ) : (
        <Skeleton className="size-20 rounded-lg" />
      )}
      {percent !== undefined && (
        <>
          <span
            role="progressbar"
            aria-label={`Compressing ${name}`}
            aria-valuenow={percent}
            className={cn("absolute bottom-1 left-1", VIDEO_MARK)}
          >
            {percent}%
          </span>
          <RemoveButton label={`Remove ${name}`} onClick={cancel} />
        </>
      )}
    </>
  )
}

const VIDEO_MARK =
  "flex items-center gap-1 rounded-md bg-black/65 px-1 py-0.5 text-xs text-white tabular-nums"

interface UnsentVideoProps {
  name: string
  video: ZernoUnsentVideo
}

function UnsentVideo({ name, video: { seconds, poster } }: UnsentVideoProps) {
  return (
    <>
      <img
        src={fileUrl(poster.id, [poster.bytes], poster.type)}
        alt={name}
        className="size-20 rounded-lg object-cover"
      />
      <span className={cn("absolute bottom-1 left-1", VIDEO_MARK)}>
        <PlayIcon className="size-3 fill-current" />
        {seconds > 0 && formatDuration(seconds)}
      </span>
    </>
  )
}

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
