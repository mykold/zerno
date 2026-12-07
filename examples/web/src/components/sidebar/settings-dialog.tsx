import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import {
  ChevronRightIcon,
  MonitorIcon,
  PlusIcon,
  RotateCcwIcon,
  SettingsIcon,
  SmartphoneIcon,
  TabletIcon,
  Trash2Icon,
  type LucideIcon,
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
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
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
import { useDevices, useDocSelector } from "zerno-react"
import { toast } from "sonner"
import { useAppContext } from "@/app-context"
import type { ZernoDevice } from "@/service"
import { formatDate, shrinkIdentifier } from "@/utilities"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { requestStorageDeletion } from "@/storage"
import { BuildVersion } from "@/components/build-version"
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
        onEscapeKeyDown={(e) => {
          // Escape in an inline editor cancels the edit, not the dialog
          if ((e.target as Element).closest("[data-inline-editor]")) {
            e.preventDefault()
          }
        }}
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

          <DevicesSection />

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

      <DialogFooter className="flex-row items-center justify-end p-4 pt-2">
        <BuildVersion className="mr-auto" />
        <DialogClose asChild>
          <Button variant="outline">Cancel</Button>
        </DialogClose>
        <Button onClick={save} disabled={!dirty}>
          Save and reload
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

function Section({ title, value, forceOpen = false, children }: SectionProps) {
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

// MARK: DevicesSection

const DEVICE_KINDS: [ZernoDevice["kind"], string, LucideIcon][] = [
  ["phone", "Phone", SmartphoneIcon],
  ["tablet", "Tablet", TabletIcon],
  ["desktop", "Desktop", MonitorIcon],
]

const DEVICE_ICONS: Record<ZernoDevice["kind"], LucideIcon> = {
  phone: SmartphoneIcon,
  tablet: TabletIcon,
  desktop: MonitorIcon,
}

function DevicesSection() {
  const { workspace, account, service } = useAppContext()
  const devices = useDevices(account)
  const records = useDocSelector(workspace, (d) => d.devices)
  const [me] = useState(() => service.zerno.identity.id("string"))
  const [code, setCode] = useState("")
  const [isLinking, setIsLinking] = useState(false)
  const [editing, setEditing] = useState<string>()
  const rows = useRef(new Map<string, HTMLButtonElement>())

  const link = async () => {
    if (!code.trim()) {
      toast.error("Paste a device code")
      return
    }
    setIsLinking(true)
    try {
      await service.workspaces.linkDevice({ workspace, code })
      setCode("")
      toast.success("Device linked")
    } catch (e) {
      toast.error("Could not link device", {
        description: (e as Error).message,
      })
    }
    setIsLinking(false)
  }

  const unlink = async (device: string) => {
    try {
      await service.workspaces.unlinkDevice({ workspace, device })
      toast.success("Device removed")
    } catch (e) {
      toast.error("Could not remove device", {
        description: (e as Error).message,
      })
    }
  }

  const stopEditing = (id: string) => {
    flushSync(() => setEditing(undefined))
    rows.current.get(id)?.focus()
  }

  const save = (id: string, kind: ZernoDevice["kind"], name: string) => {
    try {
      service.workspaces.editDevice({ workspace, id, kind, name })
    } catch (e) {
      toast.error("Could not save device", {
        description: (e as Error).message,
      })
      return
    }
    stopEditing(id)
  }

  return (
    <Section title="Devices" value={devices.length || undefined}>
      <div className="flex flex-col gap-1">
        {devices.map((id) => {
          const record = records[id]
          if (record && editing === id) {
            return (
              <DeviceEditor
                key={id}
                device={record}
                onCancel={() => stopEditing(id)}
                onSave={(kind, name) => save(id, kind, name)}
              />
            )
          }

          let Icon = MonitorIcon
          let name = shrinkIdentifier(id)
          if (record) {
            Icon = DEVICE_ICONS[record.kind]
            name = record.name
          }

          return (
            <div key={id} className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                ref={(button) => {
                  if (button) rows.current.set(id, button)
                  else rows.current.delete(id)
                }}
                disabled={!record}
                aria-label={`Edit ${name}`}
                onClick={() => setEditing(id)}
                className="-mx-1.5 flex min-w-0 flex-1 items-center gap-2.5 rounded-md px-1.5 py-1 text-left transition-colors outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none"
              >
                <Icon className="size-4 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-sm">{name}</span>
                  {record && (
                    <span className="truncate text-xs text-muted-foreground">
                      Added {formatDate(record.added)}
                    </span>
                  )}
                </span>
              </button>
              {id === me ? (
                <span className="shrink-0 text-xs text-muted-foreground">
                  This device
                </span>
              ) : (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      aria-label={`Remove ${name}`}
                      onClick={() => unlink(id)}
                    >
                      <Trash2Icon />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent side="top" className="text-xs">
                    Remove device
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
          )
        })}
        <InputGroup className="mt-1">
          <InputGroupInput
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Paste a device code"
            aria-label="Device code"
            autoComplete="off"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="xs" onClick={link} disabled={isLinking}>
              Link
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </div>
    </Section>
  )
}

interface DeviceEditorProps {
  device: ZernoDevice
  onCancel: () => void
  onSave: (kind: ZernoDevice["kind"], name: string) => void
}

function DeviceEditor({ device, onCancel, onSave }: DeviceEditorProps) {
  const [kind, setKind] = useState(device.kind)
  const [name, setName] = useState(device.name)

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      onCancel()
      return
    }
    if (e.key !== "Enter" || !(e.target instanceof HTMLInputElement)) return
    e.preventDefault()
    onSave(kind, name)
  }

  return (
    <div
      data-inline-editor
      onKeyDown={handleKeyDown}
      className="flex flex-col gap-1.5 py-1"
    >
      <div className="flex min-w-0 items-center gap-2">
        <ToggleGroup
          type="single"
          variant="outline"
          size="sm"
          spacing={0}
          value={kind}
          onValueChange={(v) => v && setKind(v as ZernoDevice["kind"])}
          aria-label="Device type"
        >
          {DEVICE_KINDS.map(([value, label, Icon]) => (
            <ToggleGroupItem
              key={value}
              value={value}
              aria-label={label}
              className="text-muted-foreground data-[state=on]:text-foreground"
            >
              <Icon />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          aria-label="Device name"
          autoComplete="off"
          autoFocus
          onFocus={(e) => e.currentTarget.select()}
          className="h-7 min-w-0 flex-1"
        />
      </div>
      <div className="flex gap-3">
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-muted-foreground"
          onClick={onCancel}
        >
          <span className="pointer-coarse:hidden">escape to </span>cancel
        </Button>
        <Button
          variant="link"
          size="sm"
          className="h-auto p-0 text-muted-foreground"
          onClick={() => onSave(kind, name)}
          disabled={!name.trim()}
        >
          <span className="pointer-coarse:hidden">enter to </span>save
        </Button>
      </div>
    </div>
  )
}

// MARK: DeleteDataDialog

function DeleteDataDialog() {
  const { account } = useAppContext()
  const devices = useDevices(account)

  let about =
    "This is the only device of your account, so the account is deleted too. Link another device first to keep it."
  if (devices.length > 1) about = "Your other devices keep the account."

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
            recovered. {about}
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
