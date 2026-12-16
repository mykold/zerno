import { useState } from "react"
import {
  AlertCircleIcon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
} from "lucide-react"
import type { KeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"
import { fromBase64, useDevices } from "zerno-react"

import { Button } from "@/components/ui/button"
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import { FieldDescription, FieldError } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from "@/components/ui/input-group"
import { Label } from "@/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Textarea } from "@/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip"
import { useAppContext } from "@/app-context"
import { DatabaseDialog } from "@/components/database/database-dialog"
import { DeleteDataDialog } from "@/components/delete-data-dialog"
import { Setting } from "@/components/settings/setting"
import { useRelayConnected } from "@/hooks/use-relay-connected"
import { changeSettings, defaultSettings, settings } from "@/settings"

const FIELD_LABEL = "text-xs text-muted-foreground"

const COLLAPSIBLE_CONTENT =
  "overflow-hidden data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down motion-reduce:animate-none"

const KEYHIVE_LOG_LEVELS: KeyhiveLogLevel[] = [
  "silent",
  "error",
  "warn",
  "debug",
]

// All of these apply when the app starts
interface Form {
  endpoints: string[]
  key: string
  keyhiveLogs: KeyhiveLogLevel
  repoLogs: string
}

interface FormErrors {
  endpoint?: { index: number; message: string }
  key?: string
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

export function AdvancedTab() {
  const { account } = useAppContext()
  const devices = useDevices(account)
  const saved: Form = {
    endpoints: settings.relay.endpoints,
    key: settings.relay.key,
    keyhiveLogs: settings.keyhiveLogs,
    repoLogs: settings.repoLogs,
  }
  const [form, setForm] = useState(saved)
  const [errors, setErrors] = useState<FormErrors>({})
  const isChanged = JSON.stringify(form) !== JSON.stringify(saved)

  let deleteAbout =
    "This is the only device of your account, so the account is deleted too. Link another device first to keep it."
  if (devices.length > 1) deleteAbout = "Your other devices keep the account."

  const update = (changes: Partial<Form>) => {
    setForm({ ...form, ...changes })
    setErrors({})
  }

  const save = () => {
    const errors: FormErrors = { endpoint: checkEndpoints(form.endpoints) }
    if (!isRelayKey(form.key)) {
      errors.key = "Paste the relay's verifying key, 32 bytes in base64"
    }
    if (errors.endpoint || errors.key) {
      setErrors(errors)
      return
    }
    changeSettings({
      relay: { key: form.key, endpoints: form.endpoints },
      keyhiveLogs: form.keyhiveLogs,
      repoLogs: form.repoLogs,
    })
  }

  return (
    <div className="grid gap-6">
      <RelaySection form={form} errors={errors} onChange={update} />

      <section className="grid gap-3" aria-label="Logs">
        <h4 className="text-sm font-medium">Logs</h4>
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
      </section>

      {isChanged && (
        <div className="sticky -bottom-4 -mx-4 flex flex-wrap items-center justify-end gap-2 border-y bg-popover px-4 py-3">
          <span className="mr-auto flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400">
            <AlertCircleIcon className="size-3.5 shrink-0" />
            Page will reload on save
          </span>
          <Button variant="outline" size="sm" onClick={() => update(saved)}>
            Cancel
          </Button>
          <Button size="sm" onClick={save}>
            Save
          </Button>
        </div>
      )}

      <div className="grid gap-1">
        <Setting
          title="Database"
          about="See what is stored on this device and how much it takes"
        >
          <DatabaseDialog>
            <Button variant="outline" size="sm">
              Open
            </Button>
          </DatabaseDialog>
        </Setting>
        <Setting title="Delete all data">
          <DeleteDataDialog about={deleteAbout}>
            <Button variant="destructive" size="sm">
              Delete
            </Button>
          </DeleteDataDialog>
        </Setting>
      </div>
    </div>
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
    <section className="grid gap-3" aria-label="Relay">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium">Relay</h4>
        <span aria-live="polite" className="text-xs text-muted-foreground">
          {name}, {status}
        </span>
      </div>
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
    </section>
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
