import { StrictMode, Suspense, useCallback, useState } from "react"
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
import { Service, ChannelService, WorkspaceService } from "./service"
import { ZernoProvider } from "zerno-react"
import { TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AppRouter } from "./app-router.tsx"
import { AppSkeleton } from "@/components/app-skeleton.tsx"
import { Onboarding, OnboardingSkeleton } from "@/components/onboarding.tsx"
import { ErrorBoundary } from "@/components/error-boundary.tsx"
import { BuildVersion } from "@/components/build-version.tsx"
import { DeleteDataDialog } from "@/components/delete-data-dialog.tsx"
import { LinkDeviceDialog } from "@/components/link-device-dialog.tsx"
import { useInstallToast } from "@/hooks/use-install-toast.tsx"
import { registerServiceWorker } from "@/lib/service-worker.ts"

const KEYHIVE_STORAGE_KEY = "keyhive"
const REPO_STORAGE_KEY = "repo"
const WORKSPACE_STORAGE_KEY = "zerno-web.workspace-url"

// Started on import, so both download and compile while storage is cleaned up
const wasmReady = Promise.all([
  initializeWasm(automergeWasmUrl),
  initKeyhiveWasmFrom(keyhiveWasmUrl),
])

if (import.meta.env.ENVIRONMENT === "production") {
  registerServiceWorker().catch(console.error)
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
  useInstallToast()

  const [workspaceUrl, setWorkspaceUrl] = useState(
    () => localStorage.getItem(storageKey) as AutomergeUrl | null
  )

  const openWorkspace = useCallback(
    (url: AutomergeUrl) => {
      localStorage.setItem(storageKey, url)
      setWorkspaceUrl(url)
    },
    [storageKey]
  )

  const createAccount = async () => {
    const handle = await service.workspaces.create()
    openWorkspace(handle.url)
  }

  if (!workspaceUrl) {
    return (
      <Onboarding
        service={service}
        onCreate={createAccount}
        onLinked={openWorkspace}
      />
    )
  }
  return (
    <AppContextProvider workspaceUrl={workspaceUrl} service={service}>
      {children}
      <LinkDeviceDialog />
    </AppContextProvider>
  )
}

interface StartupErrorProps {
  title?: string
  error: unknown
  resetLabel: string
  onReset: () => void
}

// Broken settings fail every start, so the way back has to be offered before
// the app exists
function StartupError({
  title = "Zerno could not start",
  error,
  resetLabel,
  onReset,
}: StartupErrorProps) {
  let message = String(error)
  if (error instanceof Error) message = error.message

  return (
    <div className="flex h-screen w-screen flex-col items-center justify-center gap-4 bg-background px-4 text-center text-foreground">
      <TriangleAlertIcon className="h-8 w-8 text-destructive" />
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-md text-sm break-words text-muted-foreground">
        {message}
      </p>
      <BuildVersion />
      <div className="flex gap-2">
        <Button onClick={onReset}>{resetLabel}</Button>
        <DeleteDataDialog about="Your account stays only if another device is linked to it.">
          <Button variant="ghost">Delete all data</Button>
        </DeleteDataDialog>
      </div>
    </div>
  )
}

async function main() {
  const root = createRoot(document.getElementById("root")!)
  let skeleton = <OnboardingSkeleton />
  if (localStorage.getItem(WORKSPACE_STORAGE_KEY)) skeleton = <AppSkeleton />
  root.render(
    <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
      {skeleton}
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

  const workspaces = new WorkspaceService(zerno)
  const channels = new ChannelService(zerno)
  const service = new Service(zerno, workspaces, channels)

  root.render(
    <StrictMode>
      <ZernoProvider zerno={zerno}>
        <RepoContext.Provider value={repo}>
          <Suspense fallback={<AppSkeleton />}>
            <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
              <Toaster position="top-right" />
              {/* Anything thrown while rendering ends here, not in a white page */}
              <ErrorBoundary
                fallback={(error) => (
                  <StartupError
                    title="Something went wrong"
                    error={error}
                    resetLabel="Reload"
                    onReset={() => location.reload()}
                  />
                )}
              >
                <AppProvider
                  service={service}
                  storageKey={WORKSPACE_STORAGE_KEY}
                >
                  <AppRouter />
                </AppProvider>
              </ErrorBoundary>
            </ThemeProvider>
          </Suspense>
        </RepoContext.Provider>
      </ZernoProvider>
    </StrictMode>
  )
}

main().catch(console.error)
