import { useState } from "react"
import { SettingsIcon } from "lucide-react"
import { toast } from "sonner"
import {
  ContactCard,
  type KeyhiveLogLevel,
} from "@automerge/automerge-repo-keyhive"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { Separator } from "@/components/ui/separator"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { requestStorageDeletion } from "@/storage"
import { changeSettings, settings } from "@/settings"

const KEYHIVE_LOG_LEVELS: KeyhiveLogLevel[] = [
  "silent",
  "error",
  "warn",
  "info",
  "debug",
]

// MARK: RelayStatus

function RelayStatus() {
  const connected = useRelayConnected()

  let status = connected ? "Connected" : "Reconnecting..."
  if (!settings.relayUrl) status = "Offline"

  return (
    <p aria-live="polite" className="text-sm text-muted-foreground">
      {status}
    </p>
  )
}

// MARK: SettingsDialog

export function SettingsDialog() {
  const [relayUrl, setRelayUrl] = useState(settings.relayUrl)
  const [relay, setRelay] = useState(JSON.stringify(settings.relay, null, 2))
  const [keyhiveLogs, setKeyhiveLogs] = useState(settings.keyhiveLogs)
  const [repoLogs, setRepoLogs] = useState(settings.repoLogs)
  const [sound, setSound] = useState(settings.sound)

  const handleSave = () => {
    if (relayUrl && !/^wss?:\/\//.test(relayUrl)) {
      toast.error("The relay URL must start with ws:// or wss://")
      return
    }

    // A broken identity would fail every start-up, so it is checked here
    try {
      const parsed = JSON.parse(relay)
      ContactCard.fromJson(parsed.contactCardJson)
      changeSettings({
        relayUrl,
        relay: parsed,
        keyhiveLogs,
        repoLogs,
        sound,
      })
    } catch {
      toast.error("Invalid relay identity", {
        description:
          "Paste the { peerId, contactCardJson } printed by scripts:get-sync-server-selection",
      })
    }
  }

  return (
    <Dialog>
      <Tooltip>
        <TooltipTrigger asChild>
          <DialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-foreground"
              aria-label="Settings"
            >
              <SettingsIcon className="size-4" />
            </Button>
          </DialogTrigger>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs">
          Settings
        </TooltipContent>
      </Tooltip>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Settings</DialogTitle>
          <DialogDescription>
            Changes apply after the page reloads.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-6">
          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="settings-relay-url">Relay</Label>
              <RelayStatus />
            </div>
            <Input
              id="settings-relay-url"
              value={relayUrl}
              onChange={(e) => setRelayUrl(e.target.value.trim())}
              placeholder="Empty to work offline"
              autoComplete="off"
            />
            <Textarea
              aria-label="Relay identity"
              value={relay}
              onChange={(e) => setRelay(e.target.value)}
              className="min-h-24 font-mono text-xs"
            />
            <p className="text-sm text-muted-foreground">
              Only people on the same relay see your changes.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="settings-keyhive-logs">Keyhive logs</Label>
              <Select
                value={keyhiveLogs}
                onValueChange={(v) => setKeyhiveLogs(v as KeyhiveLogLevel)}
              >
                <SelectTrigger id="settings-keyhive-logs" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent position="popper">
                  {KEYHIVE_LOG_LEVELS.map((level) => (
                    <SelectItem key={level} value={level}>
                      {level}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="settings-repo-logs">Repo logs</Label>
              <Input
                id="settings-repo-logs"
                value={repoLogs}
                onChange={(e) => setRepoLogs(e.target.value.trim())}
                placeholder="automerge-repo:*"
                autoComplete="off"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="settings-sound">New message sound</Label>
            <Switch
              id="settings-sound"
              checked={sound}
              onCheckedChange={setSound}
            />
          </div>

          <Separator />

          <div className="flex items-center justify-between gap-2">
            <div className="grid gap-1">
              <Label>Delete all data</Label>
              <p className="text-sm text-muted-foreground">
                Including your identity, it cannot be recovered.
              </p>
            </div>
            <DeleteDataDialog />
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={handleSave}>Save & reload</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// MARK: DeleteDataDialog

function DeleteDataDialog() {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="destructive" size="sm">
          Delete
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Delete all data?</DialogTitle>
          <DialogDescription>
            Everything stored on this device is deleted for good and cannot be
            recovered.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button variant="destructive" onClick={requestStorageDeletion}>
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
