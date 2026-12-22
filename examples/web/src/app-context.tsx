import { createContext, useContext, useEffect } from "react"
import type { AutomergeUrl, DocHandle } from "zerno-react"

import type { Service, ZernoWorkspace } from "@/service"
import { useDocHandle, useDocSelector } from "zerno-react"
import { detectDevice } from "@/lib/device"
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
  children: React.ReactNode
}

export function AppContextProvider({
  workspaceUrl,
  service,
  children,
}: AppContextProviderProps) {
  const workspace = useDocHandle<ZernoWorkspace>(workspaceUrl, {
    suspense: true,
  })

  const account = useDocSelector(workspace, (d) => d.account)
  const isNewer = useDocSelector(
    workspace,
    (d) => service.workspaces.documents.status(d) === "newer"
  )

  useEffect(() => {
    if (isNewer) return
    const { kind, name } = detectDevice()
    service.workspaces.rememberDevice({ workspace, kind, name })
  }, [service, workspace, isNewer])

  if (isNewer) return <UpdateApp />
  return (
    <AppContext.Provider value={{ workspace, account, service }}>
      {children}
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
