import { StrictMode, Suspense, useEffect, useState } from "react"
import { createRoot } from "react-dom/client"

import "@automerge/automerge-subduction"
import { initializeWasm } from "@automerge/automerge/slim"
import automergeWasmUrl from "@automerge/automerge/automerge.wasm?url"
import keyhiveWasmUrl from "@keyhive/keyhive/keyhive_wasm.wasm?url"
import { RepoContext } from "@automerge/react/slim"
import { Repo, type AutomergeUrl } from "@automerge/automerge-repo"
import {
  initKeyhiveWasmFrom,
  initializeAutomergeRepoKeyhive,
  setKeyhiveLogLevel,
} from "@automerge/automerge-repo-keyhive"
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-storage-indexeddb"
import { Zerno } from "zerno-core"

import "./index.css"
import {
  changeSettings,
  defaultSettings,
  resetSettings,
  settings,
  settingsError,
} from "./settings.ts"
import { deletePendingStorage } from "./storage.ts"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { AppContextProvider } from "@/app-context.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import {
  Service,
  ChannelService,
  PhonebookService,
  WorkspaceService,
} from "./service"
import { ZernoProvider } from "zerno-react"
import { Loader2Icon, TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AppRouter } from "./app-router.tsx"

const KEYHIVE_STORAGE_KEY = "keyhive"
const REPO_STORAGE_KEY = "repo"

// Started on import, so both download and compile while storage is cleaned up
const wasmReady = Promise.all([
  initializeWasm(automergeWasmUrl),
  initKeyhiveWasmFrom(keyhiveWasmUrl),
])

if (import.meta.env.ENVIRONMENT === "production") {
  navigator.serviceWorker.register("/sw.js").catch(console.error)
}

async function createKeyhiveRepo() {
  await wasmReady
  setKeyhiveLogLevel(settings.keyhiveLogs)

  const { hive, repo } = await initializeAutomergeRepoKeyhive({
    createRepo: (config) => new Repo(config),
    storage: new IndexedDBStorageAdapter(KEYHIVE_STORAGE_KEY),
    peerIdSuffix: "zerno-web",
    automaticArchiveIngestion: true,
    cachingMode: "periodic",
    syncServer: settings.relay.syncServer,
    repo: {
      storage: new IndexedDBStorageAdapter(REPO_STORAGE_KEY),
      subductionWebsocketEndpoints: settings.relay.subductionWebsocketEndpoints,
      enableRemoteHeadsGossiping: true,
    },
    shareConfigDebounceMs: 50,
  })

  return { hive, repo }
}

export interface AppProviderProps {
  children: React.ReactNode
  service: Service
  storageKey: string
}

export function AppProvider({
  children,
  service,
  storageKey,
}: AppProviderProps) {
  const [workspaceUrl, setWorkspaceUrl] = useState<AutomergeUrl | undefined>()

  useEffect(() => {
    async function initWorkspace() {
      let workspaceUrl = localStorage.getItem(storageKey) as AutomergeUrl | null
      if (!workspaceUrl) {
        const handle = await service.workspaces.create()
        workspaceUrl = handle.url
        localStorage.setItem(storageKey, workspaceUrl)
      }
      setWorkspaceUrl(workspaceUrl)
    }
    initWorkspace().catch(console.error)
  }, [service, storageKey])

  if (!workspaceUrl) return <Fallback text="Setting up your workspace..." />
  return (
    <AppContextProvider workspaceUrl={workspaceUrl} service={service}>
      {children}
    </AppContextProvider>
  )
}

function Fallback({ text }: { text: string }) {
  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-background text-foreground">
      <Loader2Icon className="h-8 w-8 animate-spin text-muted-foreground" />
      <p className="animate-pulse text-sm font-medium text-muted-foreground">
        {text}
      </p>
    </div>
  )
}

interface StartupErrorProps {
  error: unknown
  resetLabel: string
  onReset: () => void
}

// Broken settings fail every start, so the way back has to be offered before
// the app exists
function StartupError({ error, resetLabel, onReset }: StartupErrorProps) {
  let message = String(error)
  if (error instanceof Error) message = error.message

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center text-foreground">
      <TriangleAlertIcon className="h-8 w-8 text-destructive" />
      <p className="text-sm font-medium">Zerno could not start</p>
      <p className="max-w-md text-sm break-words text-muted-foreground">
        {message}
      </p>
      <Button onClick={onReset}>{resetLabel}</Button>
    </div>
  )
}

async function main() {
  const root = createRoot(document.getElementById("root")!)
  root.render(
    <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
      <Fallback text="Starting up Zerno..." />
    </ThemeProvider>
  )

  if (settingsError) {
    root.render(
      <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
        <StartupError
          error={settingsError}
          resetLabel="Reset settings"
          onReset={resetSettings}
        />
      </ThemeProvider>
    )
    throw settingsError
  }

  await deletePendingStorage(KEYHIVE_STORAGE_KEY, REPO_STORAGE_KEY)
  let created: Awaited<ReturnType<typeof createKeyhiveRepo>>
  try {
    created = await createKeyhiveRepo()
  } catch (e) {
    const resetRelay = () => changeSettings({ relay: defaultSettings.relay })
    root.render(
      <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
        <StartupError
          error={e}
          resetLabel="Reset relay to default"
          onReset={resetRelay}
        />
      </ThemeProvider>
    )
    throw e
  }
  const { hive, repo } = created

  const zerno = new Zerno({ repo, hive })

  const phonebooks = new PhonebookService(zerno)
  const workspaces = new WorkspaceService(zerno, phonebooks)
  const channels = new ChannelService(zerno)
  const service = new Service(zerno, workspaces, channels, phonebooks)

  root.render(
    <StrictMode>
      <ZernoProvider zerno={zerno}>
        <RepoContext.Provider value={repo}>
          <Suspense fallback={<Fallback text="Syncing with network..." />}>
            <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
              <Toaster position="top-right" />
              <AppProvider
                service={service}
                storageKey="zerno-web.workspace-url"
              >
                <AppRouter />
              </AppProvider>
            </ThemeProvider>
          </Suspense>
        </RepoContext.Provider>
      </ZernoProvider>
    </StrictMode>
  )
}

main().catch(console.error)
