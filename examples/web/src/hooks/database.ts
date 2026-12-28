import { useCallback, useEffect, useState } from "react"
import type { AutomergeUrl } from "@automerge/automerge-repo"
import { toast } from "sonner"
import { useZerno } from "zerno-react"

import { useAppContext } from "@/app-context"
import { useRelayConnected } from "@/hooks/relay"
import type { DatabaseGroup, OpenedDocument } from "@/service"

/** Otherwise a browser that runs out of space may delete all of it by itself */
export function useKeepStorage() {
  useEffect(() => {
    navigator.storage.persist().catch(console.error)
  }, [])
}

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
export const SYNC_MS = 10_000

/** Runs `migrate` once this device has the changes of the others */
function useMigration(migrate: () => Promise<void>) {
  const isConnected = useRelayConnected()
  const [isMigrating, setIsMigrating] = useState(false)
  const [error, setError] = useState<Error>()

  useEffect(() => {
    if (!isConnected) return
    const timer = setTimeout(() => {
      setIsMigrating(true)
      migrate().catch((e: Error) => {
        console.error("Could not upgrade the data", e)
        setError(e)
      })
    }, SYNC_MS)
    return () => clearTimeout(timer)
  }, [migrate, isConnected])

  return { isConnected, isMigrating, error }
}

/** Brings your own data to the version of this build */
export function useMigrateWorkspace() {
  const { workspace, service } = useAppContext()
  const migrate = useCallback(async () => {
    await service.workspaces.documents.migrate(workspace)
  }, [service, workspace])
  return useMigration(migrate)
}

/** The same for the channels that you administer */
export function useMigrateChannels() {
  const { workspace, service } = useAppContext()
  const migrate = useCallback(
    () => service.migrateChannels(workspace),
    [service, workspace]
  )
  const { error } = useMigration(migrate)

  useEffect(() => {
    if (!error) return
    toast.error("Could not upgrade your channels", {
      id: "migrate",
      description: `${error.message}. It is tried again at the next start.`,
    })
  }, [error])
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

/** Once on every device, when the start is no longer busy */
export function useShareLists() {
  const { workspace, service } = useAppContext()
  useEffect(() => {
    const timer = setTimeout(() => {
      service.shareLists(workspace).catch(console.error)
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
