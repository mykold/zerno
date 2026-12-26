import { createContext, useContext, useEffect } from "react"
import type { AutomergeUrl, DocHandle } from "zerno-react"

import type { Service, ZernoWorkspace } from "@/service"
import { useDevices, useDocHandle, useDocSelector } from "zerno-react"
import { MigrateAccount } from "@/components/migrate-account"
import { UpdateApp } from "@/components/update-app"

interface AppContextValue {
  workspace: DocHandle<ZernoWorkspace>
  account: string /* Account id */
  service: Service
}

const AppContext = createContext<AppContextValue | null>(null)

export interface AppContextProviderProps {
  workspaceUrl: AutomergeUrl
  service: Service
  /** Another device removed this one from the account */
  onRemoved: () => void
  children: React.ReactNode
}

export function AppContextProvider({
  workspaceUrl,
  service,
  onRemoved,
  children,
}: AppContextProviderProps) {
  const workspace = useDocHandle<ZernoWorkspace>(workspaceUrl, {
    suspense: true,
  })

  const account = useDocSelector(workspace, (d) => d.account)
  const status = useDocSelector(workspace, (d) =>
    service.workspaces.documents.status(d)
  )

  // None until they are loaded
  const devices = useDevices(account)
  const isRemoved =
    devices.length > 0 && !devices.includes(service.zerno.identity.id)
  useEffect(() => {
    if (isRemoved) onRemoved()
  }, [isRemoved, onRemoved])

  if (status === "newer") return <UpdateApp />
  return (
    <AppContext.Provider value={{ workspace, account, service }}>
      {status === "old" ? <MigrateAccount /> : children}
    </AppContext.Provider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppContext() {
  const context = useContext(AppContext)
  if (!context) {
    throw new Error("useAppContext must be used within an AppProvider")
  }
  return context
}
