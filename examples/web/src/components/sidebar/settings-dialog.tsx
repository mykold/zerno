import { useState } from "react"
import {
  ChevronRightIcon,
  PlusIcon,
  RotateCcwIcon,
  SettingsIcon,
  Trash2Icon,
} from "lucide-react"
import {
  ContactCard,
  type KeyhiveLogLevel,
  type SyncServerIdentity,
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemTitle,
} from "@/components/ui/item"
import { FieldDescription, FieldError } from "@/components/ui/field"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { requestStorageDeletion } from "@/storage"
import {
  changeSettings,
  defaultSettings,
  settings,
  type Settings,
} from "@/settings"

const FIELD_LABEL = "text-xs text-muted-foreground"

const COLLAPSIBLE_CONTENT =
  "overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none"

const KEYHIVE_LOG_LEVELS: KeyhiveLogLevel[] = [
  "silent",
  "error",
  "warn",
  "info",
  "debug",
]

interface Form {
  endpoints: string[]
  identity: string
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
  sound: boolean
}

interface FormErrors {
  endpoint?: { index: number; message: string }
  identity?: string
}

function toForm(settings: Settings): Form {
  return {
    endpoints: settings.relay.subductionWebsocketEndpoints,
    identity: JSON.stringify(settings.relay.syncServer, null, 2),
    keyhiveLogs: settings.keyhiveLogs,
    repoLogs: settings.repoLogs,
    sound: settings.sound,
  }
}

function checkEndpoints(endpoints: string[]): FormErrors["endpoint"] {
  const seen = new Set<string>()
  for (const [index, url] of endpoints.entries()) {
    if (!/^wss?:\/\/./.test(url)) {
      return { index, message: "An endpoint must start with ws:// or wss://" }
    }
    if (seen.has(url)) return { index, message: "This endpoint is a duplicate" }
    seen.add(url)
  }
}

function parseIdentity(text: string): SyncServerIdentity {
  const parsed = JSON.parse(text)
  if (typeof parsed.peerId !== "string") throw new Error("No peerId")
  ContactCard.fromJson(parsed.contactCardJson)
  return parsed
}

function peerIdOf(identity: string) {
  try {
    return String(JSON.parse(identity).peerId ?? "")
  } catch {
    return ""
  }
}

// MARK: SettingsDialog

export function SettingsDialog() {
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
      <DialogContent
        aria-describedby={undefined}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 p-0 sm:max-w-lg"
      >
        <SettingsForm />
      </DialogContent>
    </Dialog>
  )
}

// MARK: SettingsForm

function SettingsForm() {
  const [form, setForm] = useState(() => toForm(settings))
  const [errors, setErrors] = useState<FormErrors>({})

  const update = (changes: Partial<Form>) => {
    setForm({ ...form, ...changes })
    setErrors({})
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(settings))

  const save = () => {
    const endpointError = checkEndpoints(form.endpoints)

    let syncServer: SyncServerIdentity | undefined
    let identityError: string | undefined
    try {
      syncServer = parseIdentity(form.identity)
    } catch {
      identityError =
        "Paste the syncServer { peerId, contactCardJson } printed by scripts:get-sync-server-selection"
    }

    if (endpointError || !syncServer) {
      setErrors({ endpoint: endpointError, identity: identityError })
      return
    }

    changeSettings({
      relay: { syncServer, subductionWebsocketEndpoints: form.endpoints },
      keyhiveLogs: form.keyhiveLogs,
      repoLogs: form.repoLogs,
      sound: form.sound,
    })
  }

  return (
    <>
      <DialogHeader className="p-4 pb-3">
        <DialogTitle className="text-lg font-semibold">Settings</DialogTitle>
      </DialogHeader>

      <ScrollArea className="min-h-0">
        <div className="flex flex-col gap-1 px-2 pb-2">
          <Item size="xs" className="border-0 px-2">
            <ItemContent className="min-w-0">
              <ItemTitle>
                <Label htmlFor="settings-sound">Sound</Label>
              </ItemTitle>
              <ItemDescription>
                When a message arrives in the background
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <Switch
                id="settings-sound"
                checked={form.sound}
                onCheckedChange={(sound) => update({ sound })}
              />
            </ItemActions>
          </Item>

          <RelaySection form={form} errors={errors} onChange={update} />

          <Section title="Developer">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                <Label htmlFor="settings-keyhive-logs" className={FIELD_LABEL}>
                  Keyhive logs
                </Label>
                <Select
                  value={form.keyhiveLogs}
                  onValueChange={(v) =>
                    update({ keyhiveLogs: v as KeyhiveLogLevel })
                  }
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
              <div className="flex flex-col gap-2">
                <Label htmlFor="settings-repo-logs" className={FIELD_LABEL}>
                  Repo logs
                </Label>
                <Input
                  id="settings-repo-logs"
                  value={form.repoLogs}
                  onChange={(e) => update({ repoLogs: e.target.value.trim() })}
                  placeholder="automerge-repo:*"
                  autoComplete="off"
                />
              </div>
            </div>
          </Section>

          <Item size="xs" className="border-0 px-2">
            <ItemContent className="min-w-0">
              <ItemTitle>Delete all data</ItemTitle>
            </ItemContent>
            <ItemActions>
              <DeleteDataDialog />
            </ItemActions>
          </Item>
        </div>
      </ScrollArea>

      <DialogFooter className="flex-row justify-end p-4 pt-2">
        <DialogClose asChild>
          <Button variant="outline">Cancel</Button>
        </DialogClose>
        <Button onClick={save} disabled={!dirty}>
          Save & reload
        </Button>
      </DialogFooter>
    </>
  )
}

// MARK: Section

interface SectionProps {
  title: string
  value?: React.ReactNode
  forceOpen?: boolean
  children: React.ReactNode
}

function Section({ title, value, forceOpen, children }: SectionProps) {
  const [open, setOpen] = useState(false)

  return (
    <Collapsible
      open={open || forceOpen}
      onOpenChange={setOpen}
      className="rounded-lg transition-colors duration-200 data-[state=open]:bg-muted/50"
    >
      <CollapsibleTrigger asChild>
        <Item
          asChild
          size="xs"
          className="cursor-pointer border-0 px-2 text-left hover:bg-muted/50"
        >
          <button type="button">
            <ItemContent className="min-w-0">
              <ItemTitle>{title}</ItemTitle>
            </ItemContent>
            <ItemActions className="min-w-0 text-muted-foreground">
              <span className="truncate text-xs">{value}</span>
              <ChevronRightIcon className="size-4 shrink-0 transition-transform duration-200 group-data-[state=open]/item:rotate-90" />
            </ItemActions>
          </button>
        </Item>
      </CollapsibleTrigger>
      <CollapsibleContent className={COLLAPSIBLE_CONTENT}>
        <div className="px-2 pt-1 pb-3">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

// MARK: RelaySection

interface RelaySectionProps {
  form: Form
  errors: FormErrors
  onChange: (changes: Partial<Form>) => void
}

function RelaySection({ form, errors, onChange }: RelaySectionProps) {
  const connected = useRelayConnected()
  const defaults = toForm(defaultSettings)

  let isDefault = form.identity === defaults.identity
  if (JSON.stringify(form.endpoints) !== JSON.stringify(defaults.endpoints)) {
    isDefault = false
  }

  let name = "Custom"
  if (isDefault) name = "Default"

  let status = "reconnecting"
  if (connected) status = "connected"
  if (settings.relay.subductionWebsocketEndpoints.length === 0) {
    status = "offline"
  }

  const changeEndpoint = (index: number, url: string) => {
    const endpoints = [...form.endpoints]
    endpoints[index] = url
    onChange({ endpoints })
  }

  const removeEndpoint = (index: number) => {
    onChange({ endpoints: form.endpoints.filter((_, i) => i !== index) })
  }

  const addEndpoint = () => {
    onChange({ endpoints: [...form.endpoints, ""] })
  }

  const reset = () => {
    onChange({ endpoints: defaults.endpoints, identity: defaults.identity })
  }

  return (
    <Section
      title="Relay"
      value={
        <span aria-live="polite">
          {name}, {status}
        </span>
      }
      forceOpen={Boolean(errors.endpoint || errors.identity)}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-1">
            <Label className={FIELD_LABEL}>Endpoints</Label>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Add endpoint"
                  onClick={addEndpoint}
                >
                  <PlusIcon />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="top" className="text-xs">
                Add endpoint
              </TooltipContent>
            </Tooltip>
          </div>
          {form.endpoints.length === 0 && (
            <FieldDescription className="text-xs">
              No endpoints, Zerno works offline.
            </FieldDescription>
          )}
          {form.endpoints.map((url, index) => (
            <InputGroup
              key={index}
              className="animate-in duration-200 fade-in-0 slide-in-from-top-1 motion-reduce:animate-none"
            >
              <InputGroupInput
                aria-label={`Endpoint ${index + 1}`}
                aria-invalid={errors.endpoint?.index === index}
                value={url}
                onChange={(e) => changeEndpoint(index, e.target.value.trim())}
                placeholder="wss://"
                autoComplete="off"
                className="font-mono text-xs"
              />
              <InputGroupAddon align="inline-end">
                <Tooltip>
                  <TooltipTrigger asChild>
                    <InputGroupButton
                      size="icon-xs"
                      aria-label={`Remove endpoint ${index + 1}`}
                      onClick={() => removeEndpoint(index)}
                    >
                      <Trash2Icon />
                    </InputGroupButton>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    Remove endpoint
                  </TooltipContent>
                </Tooltip>
              </InputGroupAddon>
            </InputGroup>
          ))}
          {errors.endpoint && (
            <FieldError className="animate-in text-xs fade-in-0">
              {errors.endpoint.message}
            </FieldError>
          )}
        </div>

        <IdentityField
          value={form.identity}
          error={errors.identity}
          onChange={(identity) => onChange({ identity })}
        />

        {!isDefault && (
          <Button
            variant="outline"
            size="sm"
            className="animate-in self-start duration-200 fade-in-0"
            onClick={reset}
          >
            <RotateCcwIcon />
            Reset to default
          </Button>
        )}
      </div>
    </Section>
  )
}

// MARK: IdentityField

interface IdentityFieldProps {
  value: string
  error?: string
  onChange: (value: string) => void
}

function IdentityField({ value, error, onChange }: IdentityFieldProps) {
  const [open, setOpen] = useState(false)

  let toggle = "Edit"
  if (open) toggle = "Hide"

  return (
    <Collapsible open={open || Boolean(error)} onOpenChange={setOpen}>
      <div className="flex items-center gap-2">
        <Label
          htmlFor="settings-relay-sync-server"
          className={`shrink-0 ${FIELD_LABEL}`}
        >
          Sync server
        </Label>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {peerIdOf(value)}
        </span>
        <CollapsibleTrigger asChild>
          <Button variant="ghost" size="xs" className="shrink-0">
            {toggle}
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className={COLLAPSIBLE_CONTENT}>
        <div className="flex flex-col gap-2 pt-2">
          <Textarea
            id="settings-relay-sync-server"
            aria-invalid={Boolean(error)}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="max-h-60 min-h-24 font-mono text-xs break-all"
          />
          {error && <FieldError className="text-xs">{error}</FieldError>}
        </div>
      </CollapsibleContent>
    </Collapsible>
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
