import { ExternalLinkIcon } from "lucide-react"

import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { useFileMetadata } from "@/hooks/files"
import { isPhoto, isVideo, type ZernoFile } from "@/service"
import { formatDateTime, formatDuration, formatSize } from "@/utilities"

export interface FileDetailsDialogProps {
  /** `undefined` closes it */
  files: ZernoFile[] | undefined
  onClose: () => void
}

/** What is known about the files of a message */
export function FileDetailsDialog({ files, onClose }: FileDetailsDialogProps) {
  return (
    <Dialog open={!!files} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[80dvh] grid-rows-[auto_minmax(0,1fr)] sm:max-w-sm"
      >
        <DialogTitle>File details</DialogTitle>
        <div className="-mx-4 grid gap-5 overflow-y-auto px-4">
          {files?.map((file) => (
            <FileDetails key={file.id} file={file} />
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function FileDetails({ file }: { file: ZernoFile }) {
  const [state, request] = useFileMetadata(file)
  const metadata = state.status === "loaded" ? state.metadata : undefined
  const { place, takenAt, camera } = metadata ?? {}
  const isTaken = isPhoto(file) || isVideo(file)

  return (
    <div className="grid content-start gap-3 text-sm">
      <dl className="grid gap-2.5">
        <Detail label="Name">{file.name}</Detail>
        {takenAt !== undefined && (
          <Detail label="Taken">{formatDateTime(takenAt)}</Detail>
        )}
        {place && (
          <Detail label="Place">
            <a
              href={mapUrl(place)}
              target="_blank"
              rel="noreferrer"
              title="Open on openstreetmap.org"
              className="inline-flex items-center gap-1 underline underline-offset-3 hover:no-underline"
            >
              {place.latitude.toFixed(4)}, {place.longitude.toFixed(4)}
              <ExternalLinkIcon className="size-3.5" />
            </a>
          </Detail>
        )}
        {camera && <Detail label="Camera">{camera}</Detail>}
        {isPhoto(file) && (
          <Detail label="Dimensions">
            {file.photo.width} x {file.photo.height}
          </Detail>
        )}
        {isVideo(file) && file.video.seconds > 0 && (
          <Detail label="Length">{formatDuration(file.video.seconds)}</Detail>
        )}
        <Detail label="Size">{formatSize(file.size)}</Detail>
        <Detail label="Type">{file.type}</Detail>
      </dl>
      {isTaken && state.status === "waiting" && (
        <Button variant="outline" size="sm" onClick={request}>
          Load to see where and when it was taken
        </Button>
      )}
      {isTaken && state.status === "loading" && (
        <p className="text-xs text-muted-foreground">Loading...</p>
      )}
      {isTaken && state.status === "loaded" && !metadata && (
        <p className="text-xs text-muted-foreground">
          It does not say where or when it was taken.
        </p>
      )}
    </div>
  )
}

interface DetailProps {
  label: string
  children: React.ReactNode
}

function Detail({ label, children }: DetailProps) {
  return (
    <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="wrap-anywhere">{children}</dd>
    </div>
  )
}

function mapUrl(place: { latitude: number; longitude: number }): string {
  const latitude = place.latitude.toFixed(6)
  const longitude = place.longitude.toFixed(6)
  const url = new URL("https://www.openstreetmap.org/")
  url.searchParams.set("mlat", latitude)
  url.searchParams.set("mlon", longitude)
  url.hash = `map=16/${latitude}/${longitude}`
  return url.href
}
