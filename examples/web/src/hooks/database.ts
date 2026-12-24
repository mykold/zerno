import { useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useRelayConnected } from "@/hooks/relay"
import type { DatabaseGroup, OpenedDocument } from "@/service"

/** What is stored on this device, `undefined` until it is read */
export function useDatabase() {
  const { workspace, service } = useAppContext()
  const [groups, setGroups] = useState<DatabaseGroup[]>()
  const [isReading, setIsReading] = useState(true)

  const [reads, setReads] = useState(0)

  useEffect(() => {
    service.database
      .read(workspace)
      .then(setGroups, (e: Error) =>
        toast.error("Could not read the database", { description: e.message })
      )
      .finally(() => setIsReading(false))
  }, [service, workspace, reads])

  const refresh = () => {
    setIsReading(true)
    setReads(reads + 1)
  }
  return { groups, isReading, refresh }
}

/** `undefined` while it opens, `null` when this device cannot read it */
export function useOpenedDocument(
  url: AutomergeUrl
): OpenedDocument | null | undefined {
  const { service } = useAppContext()
  const [document, setDocument] = useState<OpenedDocument | null>()

  useEffect(() => {
    let isMounted = true
    service.database.open(url).then((document) => {
      if (isMounted) setDocument(document ?? null)
    })
    return () => {
      isMounted = false
    }
  }, [service, url])

  return document
}

// Another device may have done it already, its changes come first
const SYNC_MS = 10_000

/** Brings the data to the version of this build */
export function useMigrate() {
  const { workspace, service } = useAppContext()
  const isConnected = useRelayConnected()

  useEffect(() => {
    if (!isConnected) return
    const timer = setTimeout(() => {
      service.migrate(workspace).catch((e: Error) => {
        console.error("Could not upgrade the data", e)
        toast.error("Could not upgrade your data", {
          id: "migrate",
          description: `${e.message}. It is tried again at the next start.`,
        })
      })
    }, SYNC_MS)
    return () => clearTimeout(timer)
  }, [service, workspace, isConnected])
}

/** Once a start, when it is no longer busy */
export function useEraseRemoved() {
  const { workspace, service } = useAppContext()
  useEffect(() => {
    const timer = setTimeout(() => {
      service.eraseRemoved(workspace).catch(console.error)
    }, 2 * SYNC_MS)
    return () => clearTimeout(timer)
  }, [service, workspace])
}

/** Makes the next start faster, while nobody looks at this one */
export function useCompact() {
  const zerno = useZerno()
  useEffect(() => {
    const onHide = () => {
      if (document.hidden) zerno.compact().catch(console.error)
    }
    document.addEventListener("visibilitychange", onHide)
    return () => document.removeEventListener("visibilitychange", onHide)
  }, [zerno])
}
