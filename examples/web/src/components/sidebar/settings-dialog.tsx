import { useRef, useState } from "react"
import { flushSync } from "react-dom"
import {
  AlertCircleIcon,
  ChevronRightIcon,
  MonitorIcon,
  PencilIcon,
  PlusIcon,
  RotateCcwIcon,
  SmartphoneIcon,
  TabletIcon,
  Trash2Icon,
  type LucideIcon,
} from "lucide-react"
import type { KeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import { canNotify } from "@/hooks/use-message-notifications"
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
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { fromBase64, useDevices, useDocSelector } from "zerno-react"
import { toast } from "sonner"
import { useAppContext } from "@/app-context"
import { DEFAULT_PRIVACY, type ZernoDevice, type ZernoPrivacy } from "@/service"
import { formatDate, shrinkIdentifier } from "@/utilities"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { useInstall } from "@/hooks/use-install"
import { BuildVersion } from "@/components/build-version"
import { DatabaseDialog } from "@/components/database/database-dialog"
import { DeleteDataDialog } from "@/components/delete-data-dialog"
import { InstallItem } from "@/components/install-item"
import { PrivacySwitches } from "@/components/privacy-switches"
import { useOnlineDevices } from "@/hooks/use-online"
import { deviceCode } from "@/lib/device-link"
import {
  changeSettings,
  defaultSettings,
  LOAD_LIMITS,
  needsReload,
  settings,
  type LoadLimit,
  type Settings,
} from "@/settings"

const FIELD_LABEL = "text-xs text-muted-foreground"

const COLLAPSIBLE_CONTENT =
  "overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none"

const KEYHIVE_LOG_LEVELS: KeyhiveLogLevel[] = [
  "silent",
  "error",
  "warn",
  "debug",
]

const SCALES = [80, 90, 100, 110, 120]

interface Form {
  endpoints: string[]
  key: string
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
  sound: boolean
  notifications: boolean
  scale: number
  loadLimit: LoadLimit
  privacy: ZernoPrivacy
}

interface FormErrors {
  endpoint?: { index: number; message: string }
  key?: string
}

function toForm(settings: Settings, privacy: ZernoPrivacy): Form {
  return {
    privacy,
    endpoints: settings.relay.endpoints,
    key: settings.relay.key,
    keyhiveLogs: settings.keyhiveLogs,
    repoLogs: settings.repoLogs,
    sound: settings.sound,
    notifications: settings.notifications,
    scale: settings.scale,
    loadLimit: settings.loadLimit,
  }
}

function toSettings(form: Form): Settings {
  return {
    relay: { key: form.key, endpoints: form.endpoints },
    keyhiveLogs: form.keyhiveLogs,
    repoLogs: form.repoLogs,
    sound: form.sound,
    notifications: form.notifications,
    scale: form.scale,
    loadLimit: form.loadLimit,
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

function isRelayKey(key: string) {
  try {
    return fromBase64(key).length === 32
  } catch {
    return false
  }
}

// MARK: SettingsDialog

interface DialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

interface SettingsDialogProps extends DialogProps {
  /** Starts with the privacy section open */
  showsPrivacy?: boolean
}

export function SettingsDialog({
  open,
  onOpenChange,
  showsPrivacy,
}: SettingsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
        <SettingsForm
          onSaved={() => onOpenChange(false)}
          showsPrivacy={showsPrivacy}
        />
      </DialogContent>
    </Dialog>
  )
}

// MARK: SettingsForm

function SettingsForm({
  onSaved,
  showsPrivacy,
}: {
  onSaved: () => void
  showsPrivacy?: boolean
}) {
  const { account, workspace, service } = useAppContext()
  const devices = useDevices(account)
  const install = useInstall()
  const privacy = useDocSelector(workspace, (d) => d.privacy) ?? DEFAULT_PRIVACY
  const saved = toForm(settings, {
    online: privacy.online,
    typing: privacy.typing,
    seen: privacy.seen,
  })
  const [form, setForm] = useState(saved)
  const [errors, setErrors] = useState<FormErrors>({})

  let deleteAbout =
    "This is the only device of your account, so the account is deleted too. Link another device first to keep it."
  if (devices.length > 1) deleteAbout = "Your other devices keep the account."

  const update = (changes: Partial<Form>) => {
    setForm({ ...form, ...changes })
    setErrors({})
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(saved)
  const willReload = dirty && needsReload(toSettings(form))

  const save = async () => {
    const endpointError = checkEndpoints(form.endpoints)

    let keyError: string | undefined
    if (!isRelayKey(form.key)) {
      keyError = "Paste the relay's verifying key, 32 bytes in base64"
    }

    if (endpointError || keyError) {
      setErrors({ endpoint: endpointError, key: keyError })
      return
    }

    if (JSON.stringify(form.privacy) !== JSON.stringify(saved.privacy)) {
      try {
        await service.profiles.setPrivacy({ workspace, privacy: form.privacy })
      } catch (e) {
        toast.error("Could not save privacy", {
          description: (e as Error).message,
        })
        return
      }
    }
    changeSettings(toSettings(form))
    onSaved()
  }

  return (
    <>
      <DialogHeader className="p-4 pb-3">
        <DialogTitle className="text-lg font-semibold">Settings</DialogTitle>
      </DialogHeader>

      <ScrollArea className="min-h-0">
        <div className="flex flex-col gap-1 px-2 pb-2">
          {install && (
            <InstallItem install={install} variant="muted" className="mb-1" />
          )}

          <Item size="xs" className="border-0 px-2">
            <ItemContent className="min-w-56">
              <ItemTitle>Interface size</ItemTitle>
              <ItemDescription>Text, buttons and spacing</ItemDescription>
            </ItemContent>
            <ItemActions>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Interface size"
                value={String(form.scale)}
                onValueChange={(v) => v && update({ scale: Number(v) })}
              >
                {SCALES.map((scale) => (
                  <ToggleGroupItem key={scale} value={String(scale)}>
                    {scale}%
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </ItemActions>
          </Item>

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

          {canNotify && (
            <Item size="xs" className="border-0 px-2">
              <ItemContent className="min-w-0">
                <ItemTitle>
                  <Label htmlFor="settings-notifications">Notifications</Label>
                </ItemTitle>
                <ItemDescription>
                  {Notification.permission === "denied"
                    ? "Blocked in the browser settings"
                    : "Shown by the system while Zerno is in the background"}
                </ItemDescription>
              </ItemContent>
              <ItemActions>
                <Switch
                  id="settings-notifications"
                  checked={form.notifications}
                  disabled={Notification.permission === "denied"}
                  onCheckedChange={async (notifications) => {
                    if (notifications) {
                      const permission = await Notification.requestPermission()
                      notifications = permission === "granted"
                    }
                    update({ notifications })
                  }}
                />
              </ItemActions>
            </Item>
          )}

          <Item size="xs" className="border-0 px-2">
            <ItemContent className="min-w-56">
              <ItemTitle>Load files automatically</ItemTitle>
              <ItemDescription>
                Photos and files up to this size, larger ones wait for a tap
              </ItemDescription>
            </ItemContent>
            <ItemActions>
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                spacing={0}
                aria-label="Load files automatically up to"
                value={String(form.loadLimit)}
                onValueChange={(v) =>
                  v && update({ loadLimit: Number(v) as LoadLimit })
                }
              >
                {LOAD_LIMITS.map((limit) => (
                  <ToggleGroupItem key={limit} value={String(limit)}>
                    {limit} MB
                  </ToggleGroupItem>
                ))}
              </ToggleGroup>
            </ItemActions>
          </Item>

          <Section title="Privacy" defaultOpen={showsPrivacy}>
            <div className="-mx-2 grid">
              <PrivacySwitches
                privacy={form.privacy}
                onChange={(privacy) => update({ privacy })}
              />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              For all your devices. The relay still knows when one is connected.
            </p>
          </Section>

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
            <div className="mt-4 flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">Database</p>
                <p className="text-xs text-muted-foreground">
                  See what is stored on this device and how much it takes
                </p>
              </div>
              <DatabaseDialog>
                <Button variant="outline" size="sm">
                  Open
                </Button>
              </DatabaseDialog>
            </div>
          </Section>

          <Item size="xs" className="border-0 px-2">
            <ItemContent className="min-w-0">
              <ItemTitle>Delete all data</ItemTitle>
            </ItemContent>
            <ItemActions>
              <DeleteDataDialog about={deleteAbout}>
                <Button variant="destructive" size="sm">
                  Delete
                </Button>
              </DeleteDataDialog>
            </ItemActions>
          </Item>
        </div>
      </ScrollArea>

      <DialogFooter className="flex-col gap-2 p-4 pt-2 sm:flex-row sm:items-center">
        {willReload ? (
          <span className="flex items-center gap-1.5 text-xs text-amber-700 sm:mr-auto dark:text-amber-400">
            <AlertCircleIcon className="size-3.5 shrink-0" />
            Page will reload on save
          </span>
        ) : (
          <BuildVersion className="sm:mr-auto" />
        )}

        <div className="flex justify-end gap-2">
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button onClick={save} disabled={!dirty}>
            Save
          </Button>
        </div>
      </DialogFooter>
    </>
  )
}

// MARK: Section

interface SectionProps {
  title: string
  value?: React.ReactNode
  defaultOpen?: boolean
  forceOpen?: boolean
  children: React.ReactNode
}

function Section({
  title,
  value,
  defaultOpen = false,
  forceOpen = false,
  children,
}: SectionProps) {
  const [open, setOpen] = useState(defaultOpen)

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
  const defaults = defaultSettings.relay

  let isDefault = form.key === defaults.key
  if (JSON.stringify(form.endpoints) !== JSON.stringify(defaults.endpoints)) {
    isDefault = false
  }

  let name = "Custom"
  if (isDefault) name = "Default"

  let status = "reconnecting"
  if (connected) status = "connected"
  if (settings.relay.endpoints.length === 0) {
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
    onChange({ endpoints: defaults.endpoints, key: defaults.key })
  }

  return (
    <Section
      title="Relay"
      value={
        <span aria-live="polite">
          {name}, {status}
        </span>
      }
      forceOpen={Boolean(errors.endpoint || errors.key)}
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

        <KeyField
          value={form.key}
          error={errors.key}
          onChange={(key) => onChange({ key })}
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

// MARK: KeyField

interface KeyFieldProps {
  value: string
  error?: string
  onChange: (value: string) => void
}

function KeyField({ value, error, onChange }: KeyFieldProps) {
  const [open, setOpen] = useState(false)

  let toggle = "Edit"
  if (open) toggle = "Hide"

  return (
    <Collapsible open={open || Boolean(error)} onOpenChange={setOpen}>
      <div className="flex items-center gap-2">
        <Label
          htmlFor="settings-relay-key"
          className={`shrink-0 ${FIELD_LABEL}`}
        >
          Key
        </Label>
        <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
          {value}
        </span>
        <CollapsibleTrigger asChild>
          <Button variant="outline" size="xs" className="shrink-0">
            {toggle}
          </Button>
        </CollapsibleTrigger>
      </div>
      <CollapsibleContent className={COLLAPSIBLE_CONTENT}>
        <div className="flex flex-col gap-2 pt-2">
          <Textarea
            id="settings-relay-key"
            aria-invalid={Boolean(error)}
            value={value}
            onChange={(e) => onChange(e.target.value.trim())}
            className="min-h-12 font-mono text-xs break-all"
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

// MARK: DevicesDialog

export function DevicesDialog({ open, onOpenChange }: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        // A phone would open its keyboard for the link field
        onOpenAutoFocus={(e) => e.preventDefault()}
        className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-sm"
      >
        <DialogHeader>
          <DialogTitle>Devices</DialogTitle>
          <DialogDescription>
            Each device reads and writes as you.
          </DialogDescription>
        </DialogHeader>
        <Devices />
      </DialogContent>
    </Dialog>
  )
}

function Devices() {
  const { workspace, account, service } = useAppContext()
  const devices = useDevices(account)
  const records = useDocSelector(workspace, (d) => d.devices)
  const online = useOnlineDevices()
  const [me] = useState(() => service.zerno.identity.id("string"))
  const [code, setCode] = useState("")
  const [isLinking, setIsLinking] = useState(false)
  const [editing, setEditing] = useState<string>()
  const [removing, setRemoving] = useState<{ id: string; name: string }>()
  const rows = useRef(new Map<string, HTMLButtonElement>())

  const link = async () => {
    if (!code.trim()) return
    setIsLinking(true)
    try {
      await service.workspaces.linkDevice({
        workspace,
        code: deviceCode(code),
      })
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
    setRemoving(undefined)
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
    <>
      <div className="-mx-4 flex min-h-0 flex-col divide-y overflow-y-auto">
        {[...devices]
          .sort((a, b) => Number(b === me) - Number(a === me))
          .map((id) => {
            const record = records[id]
            if (record && editing === id) {
              return (
                <div key={id} className="px-4 py-1.5">
                  <DeviceEditor
                    device={record}
                    onCancel={() => stopEditing(id)}
                    onSave={(kind, name) => save(id, kind, name)}
                  />
                </div>
              )
            }

            let Icon = MonitorIcon
            let name = shrinkIdentifier(id)
            if (record) {
              Icon = DEVICE_ICONS[record.kind]
              name = record.name
            }

            return (
              <div key={id} className="flex min-w-0 items-center gap-2 pr-4">
                <button
                  type="button"
                  ref={(button) => {
                    if (button) rows.current.set(id, button)
                    else rows.current.delete(id)
                  }}
                  disabled={!record}
                  aria-label={`Rename ${name}`}
                  onClick={() => setEditing(id)}
                  className="group/row flex min-w-0 flex-1 items-center gap-3 py-2 pl-4 text-left outline-none hover:bg-muted/50 focus-visible:bg-muted/50 disabled:pointer-events-none"
                >
                  <Icon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="flex min-w-0 flex-col">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm">
                      <span className="truncate">{name}</span>
                      {record && (
                        <PencilIcon className="size-3 shrink-0 text-muted-foreground opacity-0 group-hover/row:opacity-100 group-focus-visible/row:opacity-100 pointer-coarse:opacity-100" />
                      )}
                    </span>
                    {record && (
                      <span className="truncate text-xs text-muted-foreground">
                        {online.has(id) && "Online, added "}
                        {!online.has(id) && "Added "}
                        {formatDate(record.added)}
                      </span>
                    )}
                  </span>
                </button>
                {id === me ? (
                  <Badge variant="secondary">this device</Badge>
                ) : (
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-xs"
                        className="text-muted-foreground"
                        aria-label={`Remove ${name}`}
                        onClick={() => setRemoving({ id, name })}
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
      </div>

      <section className="grid gap-1.5" aria-label="Link a device">
        <h3 className="text-xs text-muted-foreground">Link a device</h3>
        <p className="text-sm text-muted-foreground">
          On the new device open Zerno and choose Link to an account. Scan its
          code with the camera of this device, or paste its link here.
        </p>
        <InputGroup className="mt-1">
          <InputGroupInput
            value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && link()}
            placeholder="Paste a device link"
            aria-label="Device link"
            autoComplete="off"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton
              size="xs"
              onClick={link}
              disabled={isLinking || !code.trim()}
            >
              Link
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </section>

      <Dialog
        open={removing !== undefined}
        onOpenChange={(open) => !open && setRemoving(undefined)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>
              It stops getting new messages. What it already has stays on it.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">Cancel</Button>
            </DialogClose>
            <Button
              variant="destructive"
              onClick={() => removing && unlink(removing.id)}
              autoFocus
            >
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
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
