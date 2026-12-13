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
import type { KeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"

import {
  Dialog,
  DialogClose,
  DialogContent,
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
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Switch } from "@/components/ui/switch"
import { Textarea } from "@/components/ui/textarea"
import { fromBase64, useDevices, useDocSelector } from "zerno-react"
import { toast } from "sonner"
import { useAppContext } from "@/app-context"
import type { ZernoDevice } from "@/service"
import { formatDate, shrinkIdentifier } from "@/utilities"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { useInstall } from "@/hooks/use-install"
import { BuildVersion } from "@/components/build-version"
import { DeleteDataDialog } from "@/components/delete-data-dialog"
import { InstallItem } from "@/components/install-item"
import { deviceCode } from "@/lib/device-link"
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
  "debug",
]

interface Form {
  endpoints: string[]
  key: string
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
  sound: boolean
  notifications: boolean
}

interface FormErrors {
  endpoint?: { index: number; message: string }
  key?: string
}

function toForm(settings: Settings): Form {
  return {
    endpoints: settings.relay.endpoints,
    key: settings.relay.key,
    keyhiveLogs: settings.keyhiveLogs,
    repoLogs: settings.repoLogs,
    sound: settings.sound,
    notifications: settings.notifications,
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
  const { account } = useAppContext()
  const devices = useDevices(account)
  const install = useInstall()
  const [form, setForm] = useState(() => toForm(settings))
  const [errors, setErrors] = useState<FormErrors>({})

  let deleteAbout =
    "This is the only device of your account, so the account is deleted too. Link another device first to keep it."
  if (devices.length > 1) deleteAbout = "Your other devices keep the account."

  const update = (changes: Partial<Form>) => {
    setForm({ ...form, ...changes })
    setErrors({})
  }

  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(settings))

  const save = () => {
    const endpointError = checkEndpoints(form.endpoints)

    let keyError: string | undefined
    if (!isRelayKey(form.key)) {
      keyError = "Paste the relay's verifying key, 32 bytes in base64"
    }

    if (endpointError || keyError) {
      setErrors({ endpoint: endpointError, key: keyError })
      return
    }

    changeSettings({
      relay: { key: form.key, endpoints: form.endpoints },
      keyhiveLogs: form.keyhiveLogs,
      repoLogs: form.repoLogs,
      sound: form.sound,
      notifications: form.notifications,
    })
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
              <DeleteDataDialog about={deleteAbout}>
                <Button variant="destructive" size="sm">
                  Delete
                </Button>
              </DeleteDataDialog>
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
          <Button variant="ghost" size="xs" className="shrink-0">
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
      toast.error("Paste a device link")
      return
    }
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
            placeholder="Paste a device link"
            aria-label="Device link"
            autoComplete="off"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton size="xs" onClick={link} disabled={isLinking}>
              Link
            </InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
        <p className="text-xs text-muted-foreground">
          To add a device, choose Link to an account on it and scan its code
        </p>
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
