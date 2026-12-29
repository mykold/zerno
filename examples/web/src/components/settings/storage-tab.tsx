import { useId, useState, useSyncExternalStore } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { FileIcon, FilmIcon, Trash2Icon } from "lucide-react"
import { useNavigate } from "react-router"
import { toast } from "sonner"
import { useDocument } from "zerno-react"

import { useAppContext } from "@/app-context"
import { DatabaseDialog } from "@/components/database/database-dialog"
import { Size } from "@/components/database/space"
import { EmojiText } from "@/components/emoji"
import { Choice } from "@/components/settings/choice"
import { Setting } from "@/components/settings/setting"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Skeleton } from "@/components/ui/skeleton"
import { Switch } from "@/components/ui/switch"
import { limitInBytes, useKeepsFiles } from "@/hooks/large-files"
import { closeSettings, useSettingsDialog } from "@/hooks/navigation"
import {
  useServerCopies,
  useStorage,
  useStoredFiles,
  type ServerCopies,
  type StorageUse,
  type StoredFile,
} from "@/hooks/storage"
import { channelPath } from "@/lib/channel-link"
import { canLinkDirectly } from "@/lib/direct-link"
import type { ZernoChannel } from "@/service"
import {
  changeSettings,
  GIVE_FILES,
  LARGE_FILES_LIMITS,
  onSettingsChange,
  settings,
  type LargeFilesLimit,
} from "@/settings"
import { formatDay } from "@/utilities"

export function StorageTab() {
  const { tab } = useSettingsDialog()
  // All tabs are there at once, and this one reads all the messages
  if (tab !== "storage") return null
  return <Storage />
}

function Storage() {
  const { use, refresh } = useStorage()
  if (!use) return <Skeleton className="h-40" />

  return (
    <div className="grid grid-cols-1 gap-6">
      <LargeFiles use={use} onChange={refresh} />
      <div className="grid grid-cols-1 gap-3">
        <SaveSpaceSetting />
        <KeepFilesSetting />
        <GiveFilesSetting />
        {canLinkDirectly && <DirectSetting />}
      </div>

      <section aria-label="Everything else" className="border-t pt-3">
        {use.temporary > 0 && (
          <Setting
            title="Opened files"
            about="Copies of large files that you opened, deleted when Zerno starts again"
          >
            <Size bytes={use.temporary} className="text-sm" />
          </Setting>
        )}
        <Setting
          title="Everything else"
          about="Messages, notes, files up to 10 MB and Zerno itself"
        >
          {use.other !== undefined && (
            <Size bytes={use.other} className="text-sm" />
          )}
          <DatabaseDialog>
            <Button variant="outline" size="sm">
              Show
            </Button>
          </DatabaseDialog>
        </Setting>
      </section>
    </div>
  )
}

// MARK: SaveSpaceSetting

function SaveSpaceSetting() {
  const id = useId()
  const keepsFiles = useKeepsFiles()
  const savesSpace = useSyncExternalStore(
    onSettingsChange,
    () => settings.savesSpace
  )
  return (
    <Setting
      title="Save space"
      about={
        keepsFiles
          ? "Not while this device keeps all large files"
          : "Removes files that you did not open for 2 weeks and can load again"
      }
      htmlFor={id}
    >
      <Switch
        id={id}
        checked={savesSpace && !keepsFiles}
        disabled={keepsFiles}
        onCheckedChange={(savesSpace) => changeSettings({ savesSpace })}
      />
    </Setting>
  )
}

// MARK: KeepFilesSetting

function KeepFilesSetting() {
  const id = useId()
  return (
    <Setting
      title="Keep all large files"
      about="Loads them by itself, so others can get them here when the sender is away"
      htmlFor={id}
    >
      <Switch
        id={id}
        checked={useKeepsFiles()}
        onCheckedChange={(keepsFiles) => changeSettings({ keepsFiles })}
      />
    </Setting>
  )
}

// MARK: GiveFilesSetting

function GiveFilesSetting() {
  const giveFiles = useSyncExternalStore(
    onSettingsChange,
    () => settings.giveFiles
  )
  return (
    <Setting
      title="Give large files to others"
      about="Those that the server does not have. Files that you sent go without asking"
      wraps
    >
      <Choice
        label="Give large files to others"
        value={giveFiles}
        options={GIVE_FILES}
        onChange={(giveFiles) => changeSettings({ giveFiles })}
        show={(option) => option[0].toUpperCase() + option.slice(1)}
      />
    </Setting>
  )
}

// MARK: DirectSetting

function DirectSetting() {
  const id = useId()
  const { service, workspace } = useAppContext()
  const [isAsking, setIsAsking] = useState(false)
  const sendsDirectly = useSyncExternalStore(
    onSettingsChange,
    () => settings.sendsDirectly
  )

  const turnOn = async () => {
    try {
      // The devices find each other there
      await service.channels.saved(workspace)
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not turn it on", { description })
      return
    }
    changeSettings({ sendsDirectly: true })
    setIsAsking(false)
  }

  return (
    <Setting
      title="Send directly between your devices"
      about="Large files go past the server when both devices are on the same network. Turn it on for each of them"
      htmlFor={id}
    >
      <Switch
        id={id}
        checked={sendsDirectly}
        onCheckedChange={(isOn) => {
          if (isOn) setIsAsking(true)
          else changeSettings({ sendsDirectly: false })
        }}
      />
      <Dialog open={isAsking} onOpenChange={setIsAsking}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Send directly between your devices?</DialogTitle>
            <DialogDescription>
              Your devices will see the network (IP) address of each other.
              Other people in your channels will not, their files go as before.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAsking(false)}>
              Cancel
            </Button>
            <Button onClick={turnOn}>Turn on</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Setting>
  )
}

// MARK: LargeFiles

interface LargeFilesProps {
  use: StorageUse
  onChange: () => void
}

function LargeFiles({ use, onChange }: LargeFilesProps) {
  const { files, isDone } = useStoredFiles(use.files)
  const [toRemove, setToRemove] = useState<StoredFile[]>()
  /** Waits until what is over it is removed */
  const [nextLimit, setNextLimit] = useState<LargeFilesLimit>()
  const { largeFiles } = useAppContext().service
  const limit = useSyncExternalStore(
    onSettingsChange,
    () => settings.largeFilesLimit
  )

  const changeLimit = async (largeFilesLimit: LargeFilesLimit) => {
    const over = await largeFiles.overLimit(limitInBytes(largeFilesLimit))
    const names = new Set(over.map(({ name }) => name))
    if (names.size === 0) return changeSettings({ largeFilesLimit })
    setNextLimit(largeFilesLimit)
    setToRemove(files.filter(({ name }) => names.has(name)))
  }

  let total = 0
  const channels = new Map<AutomergeUrl | undefined, StoredFile[]>()
  for (const file of files) {
    total += file.size
    const channelUrl = file.origin?.channelUrl
    const others = channels.get(channelUrl)
    if (others) others.push(file)
    else channels.set(channelUrl, [file])
  }

  return (
    <section aria-label="Large files" className="grid grid-cols-1 gap-3">
      <Setting title="Large files" about="Files over 10 MB on this device">
        <Size bytes={total} className="text-sm" />
        {files.length > 0 && (
          <Button
            variant="outline"
            size="sm"
            disabled={!isDone}
            onClick={() => setToRemove(files)}
          >
            Remove all
          </Button>
        )}
      </Setting>

      <Setting
        title="Limit, GB"
        about="The oldest go first when there is no room. Those that you sent stay"
        wraps
      >
        <Choice
          label="Limit of large files, GB"
          value={limit}
          options={LARGE_FILES_LIMITS}
          onChange={(limit) => {
            changeLimit(limit).catch((e: Error) =>
              toast.error("Could not change the limit", {
                description: e.message,
              })
            )
          }}
          show={(limit) => limit || "None"}
          isDisabled={() => !isDone}
        />
      </Setting>

      {files.length === 0 && (
        <p className="text-sm text-muted-foreground">
          There are none. A large file gets here when you send, load or play it.
        </p>
      )}
      {[...channels].map(([channelUrl, files]) => (
        <div key={channelUrl ?? ""} className="grid grid-cols-1 gap-1">
          <h4 className="truncate text-xs text-muted-foreground">
            {channelUrl ? (
              <ChannelName channelUrl={channelUrl} />
            ) : isDone ? (
              "Without a message"
            ) : (
              "Looking for their messages…"
            )}
          </h4>
          <ul className="grid grid-cols-1">
            {files.map((file) => (
              <FileRow
                key={file.name}
                file={file}
                isDone={isDone}
                onRemove={() => setToRemove([file])}
              />
            ))}
          </ul>
        </div>
      ))}

      {toRemove && (
        <RemoveDialog
          files={toRemove}
          isForLimit={nextLimit !== undefined}
          onClose={() => {
            setToRemove(undefined)
            setNextLimit(undefined)
          }}
          onRemoved={() => {
            if (nextLimit !== undefined) {
              changeSettings({ largeFilesLimit: nextLimit })
            }
            onChange()
          }}
        />
      )}
    </section>
  )
}

function ChannelName({ channelUrl }: { channelUrl: AutomergeUrl }) {
  const [channel] = useDocument<ZernoChannel>(channelUrl, { suspense: false })
  return channel && <EmojiText text={channel.name} />
}

// MARK: FileRow

interface FileRowProps {
  file: StoredFile
  /** Whether the search for the messages is over */
  isDone: boolean
  onRemove: () => void
}

function FileRow({ file, isDone, onRemove }: FileRowProps) {
  const { origin, size } = file
  const navigate = useNavigate()
  const Icon = origin?.file.video ? FilmIcon : FileIcon
  const name = origin?.file.name ?? "Unnamed file"

  const show = ({ channelUrl, messageId }: NonNullable<typeof origin>) => {
    closeSettings()
    navigate(channelPath({ channelUrl, messageId }))
  }

  return (
    <li className="flex items-center gap-1">
      <Button
        variant="ghost"
        disabled={!origin}
        aria-label={origin && `Show ${name} in the chat`}
        onClick={() => origin && show(origin)}
        className="h-auto min-w-0 flex-1 justify-start gap-2.5 px-2 py-1.5 text-left font-normal disabled:opacity-100"
      >
        <Icon className="size-4.5 text-muted-foreground" />
        <span className="grid min-w-0 flex-1">
          <span className="truncate">{name}</span>
          {origin && (
            <span className="text-xs text-muted-foreground">
              {formatDay(origin.createdAt)}
            </span>
          )}
        </span>
        <Size bytes={size} className="text-xs text-muted-foreground" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${name}`}
        disabled={!origin && !isDone}
        onClick={onRemove}
        className="text-muted-foreground"
      >
        <Trash2Icon />
      </Button>
    </li>
  )
}

// MARK: RemoveDialog

function aboutRemoving(files: StoredFile[], copies: ServerCopies): string {
  const isOne = files.length === 1
  const them = isOne ? "it" : "them"
  const { until, lost, isUnknown } = copies
  if (lost.length === files.length) {
    return `The server does not have ${them} any more. If nobody else in the channel does, ${isOne ? "it is" : "they are"} gone for good.`
  }
  if (lost.length > 0) {
    return `The server does not have ${lost.length} of ${files.length} any more. A file that nobody else in the channel has is gone for good.`
  }
  if (isUnknown) {
    return `The server does not answer, so it may be impossible to load ${them} again.`
  }
  if (until === undefined) return "No message needs it any more."
  return `The messages stay in the chat. You can load ${them} again, the server keeps ${them} until ${formatDay(until)}.`
}

interface RemoveDialogProps {
  files: StoredFile[]
  /** All of them have to go */
  isForLimit: boolean
  onClose: () => void
  onRemoved: () => void
}

function RemoveDialog({
  files,
  isForLimit,
  onClose,
  onRemoved,
}: RemoveDialogProps) {
  const { largeFiles } = useAppContext().service
  const copies = useServerCopies(files)
  const [isRemoving, setIsRemoving] = useState(false)
  const isOne = files.length === 1
  const others = files.filter((file) => !copies?.lost.includes(file))

  const remove = async (files: StoredFile[]) => {
    setIsRemoving(true)
    try {
      for (const file of files) await largeFiles.remove(file)
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not remove the file", { description })
    }
    onRemoved()
    onClose()
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {isOne
              ? "Remove the file from this device?"
              : `Remove ${files.length} files from this device?`}
          </DialogTitle>
          <DialogDescription>
            {copies
              ? aboutRemoving(files, copies)
              : "Asking the server whether it can be loaded again…"}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {!isForLimit && others.length > 0 && others.length < files.length && (
            <Button
              variant="outline"
              disabled={isRemoving}
              onClick={() => remove(others)}
            >
              Remove the other {others.length}
            </Button>
          )}
          <Button
            variant="destructive"
            disabled={!copies || isRemoving}
            onClick={() => remove(files)}
          >
            {isOne ? "Remove" : "Remove all"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
