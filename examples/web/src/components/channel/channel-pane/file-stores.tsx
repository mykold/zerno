import { useEffect, useState } from "react"
import { Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { useDocHandle } from "zerno-react"

import { useAppContext } from "@/app-context"
import { Setting } from "@/components/settings/setting"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { useCanWrite, useIsAdmin } from "@/hooks/channels"
import { useAllowedStores, useFileStores } from "@/hooks/file-stores"
import { allowStore, storeName } from "@/lib/file-stores"
import { askLimits, type StoreLimits } from "@/lib/sealed-files/sealed-files"
import { MAX_FILE_STORES, parseStoreUrl, type ZernoChannel } from "@/service"
import { formatSize } from "@/utilities"

import type { ViewProps } from "./index"
import { PaneBody, PaneFooter } from "./layout"

// MARK: FileStoresView

export function FileStoresView({ channelUrl }: ViewProps) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const urls = useFileStores(channelUrl)
  const isAdmin = useIsAdmin(channelUrl)
  const canWrite = useCanWrite(channelUrl)
  const canEdit = isAdmin && canWrite

  const remove = async (url: string) => {
    try {
      await service.channels.removeFileStore(channel, url)
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not remove the store", { description })
    }
  }

  return (
    <>
      <PaneBody>
        {urls.length === 0 && (
          <p className="text-sm text-muted-foreground">
            There are none, so large files go to the server of the app.
          </p>
        )}
        <ul className="grid grid-cols-1 gap-2">
          {urls.map((url) => (
            <li key={url}>
              <StoreRow
                url={url}
                onRemove={canEdit ? () => remove(url) : undefined}
              />
            </li>
          ))}
        </ul>
        {urls.length > 0 && (
          <p className="text-xs text-muted-foreground">
            A store sees the network address of your device and how large the
            files are, not what is in them. If none has room, files go to the
            server of the app.
          </p>
        )}
      </PaneBody>
      {canEdit && urls.length < MAX_FILE_STORES && (
        <AddStore channelUrl={channelUrl} />
      )}
    </>
  )
}

// MARK: StoreRow

interface StoreRowProps {
  url: string
  onRemove?: () => void
}

function StoreRow({ url, onRemove }: StoreRowProps) {
  const isAllowed = useAllowedStores()[url] === true
  const name = storeName(url)
  return (
    <Setting
      title={name}
      about={isAllowed ? <StoreState url={url} /> : "Not used on this device"}
    >
      <Switch
        aria-label={`Use ${name} on this device`}
        checked={isAllowed}
        onCheckedChange={(isAllowed) => allowStore(url, isAllowed)}
      />
      {onRemove && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={`Remove ${name}`}
          onClick={onRemove}
          className="text-muted-foreground"
        >
          <Trash2Icon />
        </Button>
      )}
    </Setting>
  )
}

/** It is asked only once this device can go there */
function StoreState({ url }: { url: string }) {
  const [limits, setLimits] = useState<StoreLimits | "none">()
  useEffect(() => {
    let isMounted = true
    askLimits(url).then((limits) => {
      if (isMounted) setLimits(limits ?? "none")
    })
    return () => {
      isMounted = false
    }
  }, [url])

  if (!limits) return "Asking…"
  if (limits === "none") return "Does not answer"
  return `${formatSize(limits.free)} free`
}

// MARK: AddStore

function AddStore({ channelUrl }: Pick<ViewProps, "channelUrl">) {
  const { service } = useAppContext()
  const channel = useDocHandle<ZernoChannel>(channelUrl, { suspense: true })
  const [text, setText] = useState("")
  const [isAdding, setIsAdding] = useState(false)

  const add = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsAdding(true)
    try {
      const url = parseStoreUrl(text)
      if (!url) throw new Error("An address is like https://files.example.com")
      if (!(await askLimits(url))) {
        throw new Error(`There is no file store at ${storeName(url)}`)
      }
      // First, or you would be asked about your own
      allowStore(url, true)
      await service.channels.addFileStore(channel, url)
      setText("")
    } catch (e) {
      const description = (e as Error).message
      toast.error("Could not add the store", { description })
    } finally {
      setIsAdding(false)
    }
  }

  return (
    <form onSubmit={add}>
      <PaneFooter>
        <Label htmlFor="store-address">Address of a store</Label>
        <Input
          id="store-address"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          placeholder="https://files.example.com"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Button type="submit" disabled={!text.trim() || isAdding}>
          {isAdding ? "Asking the store…" : "Add"}
        </Button>
      </PaneFooter>
    </form>
  )
}
