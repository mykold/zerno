import { StrictMode, Suspense, useCallback, useState } from "react"
import { createRoot } from "react-dom/client"

import "./forget-v2.ts"
import "@automerge/subduction"
import "@keyhive/keyhive"
import { initializeWasm } from "@automerge/automerge/slim"
import automergeWasmUrl from "@automerge/automerge/automerge.wasm?url"
import { RepoContext } from "@automerge/react/slim"
import { Repo, type AutomergeUrl } from "@automerge/automerge-repo"
import {
  KeyhiveBackend,
  setKeyhiveLogLevel,
} from "@automerge/automerge-repo-keyhive"
import { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"
import { Zerno, fromBase64 } from "zerno-core"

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
import { AppContextProvider, useAppContext } from "@/app-context.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import { Service, ChannelService, WorkspaceService } from "./service"
import { ZernoProvider, useDocSelector } from "zerno-react"
import { TriangleAlertIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AppRouter } from "./app-router.tsx"
import { AppSkeleton } from "@/components/app-skeleton.tsx"
import { Onboarding, OnboardingSkeleton } from "@/components/onboarding.tsx"
import { ErrorBoundary } from "@/components/error-boundary.tsx"
import { BuildVersion } from "@/components/build-version.tsx"
import { DeleteDataDialog } from "@/components/delete-data-dialog.tsx"
import { LinkDeviceDialog } from "@/components/link-device-dialog.tsx"
import { JoinChannelDialog } from "@/components/join-channel-dialog.tsx"
import { Tour } from "@/components/tour.tsx"
import { useSettleInvites } from "@/hooks/use-settle-invites"
import { useJoinNotifications } from "@/hooks/use-join-notifications"
import {
  canNotify,
  useMessageNotifications,
} from "@/hooks/use-message-notifications"
import { useInstallToast } from "@/hooks/use-install-toast.tsx"
import { registerServiceWorker } from "@/lib/service-worker.ts"

const STORAGE_KEY = "zerno"
const WORKSPACE_STORAGE_KEY = "zerno-web.workspace-url"

// Started on import, so it downloads and compiles while storage is cleaned up
const wasmReady = initializeWasm(automergeWasmUrl)

document.documentElement.style.fontSize = `${settings.scale}%`

if (import.meta.env.ENVIRONMENT === "production") {
  registerServiceWorker().catch(console.error)
}

// Held until the page closes
function holdStorageLock() {
  return new Promise<boolean>((resolve) => {
    navigator.locks.request(STORAGE_KEY, { ifAvailable: true }, (lock) => {
      resolve(lock !== null)
      if (lock) return new Promise<never>(() => {})
    })
  })
}

async function createKeyhiveRepo() {
  await wasmReady
  setKeyhiveLogLevel(settings.keyhiveLogs)

  const relays = settings.relay.endpoints.map(
    (url) => new WebSocketNetworkAdapter(url)
  )
  const backend = await KeyhiveBackend.load({
    storage: new IndexedDBStorageAdapter({ database: STORAGE_KEY }),
    network: relays,
    relays: [fromBase64(settings.relay.key)],
  })
  const repo = new Repo({ backend })

  return { backend, repo, relays }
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
      <JoinChannelDialog />
      <InviteSettler />
      <Tour />
      {settings.notifications && canNotify && <MessageNotifications />}
    </AppContextProvider>
  )
}

function InviteSettler() {
  useSettleInvites()
  useJoinNotifications()
  return null
}

// Per channel, since on a phone the sidebar that loads them is often closed
function MessageNotifications() {
  const { workspace } = useAppContext()
  const urls = useDocSelector(workspace, (d) => d.channels.join(" "))
  return urls
    .split(" ")
    .filter(Boolean)
    .map((url) => <ChannelNotifications key={url} url={url as AutomergeUrl} />)
}

function ChannelNotifications({ url }: { url: AutomergeUrl }) {
  useMessageNotifications(url)
  return null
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

  // automerge-repo 3 takes one live backend per database, a second tab would
  // corrupt it
  if (!(await holdStorageLock())) {
    root.render(
      <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
        <StartupError
          title="Zerno is open in another tab"
          error="Close it, then reload this one."
          resetLabel="Reload"
          onReset={() => location.reload()}
        />
      </ThemeProvider>
    )
    return
  }

  await deletePendingStorage(STORAGE_KEY)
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
  const { backend, repo, relays } = created

  const zerno = new Zerno({ repo, backend })

  const workspaces = new WorkspaceService(zerno)
  const channels = new ChannelService(zerno)
  const service = new Service(zerno, workspaces, channels, relays)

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
