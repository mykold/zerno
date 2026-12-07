import { createContext, useContext, useEffect } from "react"
import type { AutomergeUrl, DocHandle } from "@automerge/react"

import type { Service, ZernoWorkspace } from "@/service"
import { useDocHandle, useDocSelector } from "zerno-react"
import { detectDevice } from "@/lib/device"

interface AppContextValue {
  workspace: DocHandle<ZernoWorkspace>
  account: string /* Identifier hex */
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

  useEffect(() => {
    const { kind, name } = detectDevice()
    service.workspaces.rememberDevice({ workspace, kind, name })
  }, [service, workspace])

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
