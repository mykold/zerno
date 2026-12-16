import {
  StrictMode,
  Suspense,
  useCallback,
  useState,
  useSyncExternalStore,
} from "react"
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
  onSettingsChange,
  defaultSettings,
  resetSettings,
  settings,
  settingsError,
} from "./settings.ts"
import { deletePendingStorage } from "./storage.ts"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { AppContextProvider, useAppContext } from "@/app-context.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import {
  Service,
  ChannelService,
  DatabaseService,
  FileService,
  ProfileService,
  WorkspaceService,
} from "./service"
import { ZernoProvider, useDocSelector } from "zerno-react"
import {
  AppWindowIcon,
  RotateCwIcon,
  SettingsIcon,
  TriangleAlertIcon,
  UnplugIcon,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { AppRouter } from "./app-router.tsx"
import { AppSkeleton } from "@/components/app-skeleton.tsx"
import {
  Onboarding,
  OnboardingSkeleton,
  type AccountSetup,
} from "@/components/onboarding.tsx"
import { AccountDefaults } from "@/components/account-defaults.tsx"
import { ErrorBoundary } from "@/components/error-boundary.tsx"
import { ErrorScreen } from "@/components/error-screen.tsx"
import { LinkDeviceDialog } from "@/components/link-device-dialog.tsx"
import { JoinChannelDialog } from "@/components/join-channel-dialog.tsx"
import { Tour } from "@/components/tour.tsx"
import { useCompact } from "@/hooks/use-compact"
import { useSettleInvites } from "@/hooks/use-settle-invites"
import { OnlineProvider } from "@/hooks/use-online"
import { ProfilesProvider } from "@/hooks/use-profiles"
import { useShareProfile } from "@/hooks/use-share-profile"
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

function applyScale() {
  document.documentElement.style.fontSize = `${settings.scale}%`
}
applyScale()
onSettingsChange(applyScale)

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
  const storage = new IndexedDBStorageAdapter({ database: STORAGE_KEY })
  const backend = await KeyhiveBackend.load({
    storage,
    network: relays,
    relays: [fromBase64(settings.relay.key)],
  })
  const repo = new Repo({ backend })

  return { backend, repo, relays, storage }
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
  const hasNotifications = useSyncExternalStore(
    onSettingsChange,
    () => settings.notifications
  )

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

  const [hasSkipped, setHasSkipped] = useState(false)
  const createAccount = async (setup: AccountSetup) => {
    const handle = await service.workspaces.create(setup)
    setHasSkipped(setup.hasSkipped ?? false)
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
      <ProfilesProvider>
        <OnlineProvider>
          {children}
          <LinkDeviceDialog />
          <JoinChannelDialog />
          <Background />
          <AccountDefaults hasSkipped={hasSkipped} />
          <Tour />
          {hasNotifications && canNotify && <MessageNotifications />}
        </OnlineProvider>
      </ProfilesProvider>
    </AppContextProvider>
  )
}

function Background() {
  useCompact()
  useSettleInvites()
  useShareProfile()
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
        <ErrorScreen
          icon={<SettingsIcon />}
          title="Settings can't be read"
          description="Something changed them outside the app. Reset them to the defaults; your account and channels stay."
          actions={<Button onClick={resetSettings}>Reset settings</Button>}
          error={settingsError}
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
        <ErrorScreen
          icon={<AppWindowIcon />}
          title="Zerno is open in another tab"
          description="It runs in one tab at a time. Keep using the other tab, or close it and this one opens by itself."
          actions={
            <Button variant="outline" onClick={() => location.reload()}>
              <RotateCwIcon />
              Reload
            </Button>
          }
        />
      </ThemeProvider>
    )
    // The lock frees up once the other tab closes
    navigator.locks.request(STORAGE_KEY, () => location.reload())
    return
  }

  await deletePendingStorage(STORAGE_KEY)
  let created: Awaited<ReturnType<typeof createKeyhiveRepo>>
  try {
    created = await createKeyhiveRepo()
  } catch (e) {
    const resetRelay = () => {
      changeSettings({ relay: defaultSettings.relay })
      location.reload()
    }
    root.render(
      <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
        <ErrorScreen
          icon={<UnplugIcon />}
          title="Zerno could not start"
          description="Most often the relay in the settings is wrong. Resetting it keeps your account and channels."
          actions={
            <>
              <Button onClick={resetRelay}>Reset relay</Button>
              <Button variant="outline" onClick={() => location.reload()}>
                <RotateCwIcon />
                Reload
              </Button>
            </>
          }
          error={e}
          canDeleteData
        />
      </ThemeProvider>
    )
    throw e
  }
  const { backend, repo, relays, storage } = created

  const zerno = new Zerno({ repo, backend })

  const profiles = new ProfileService(zerno)
  const workspaces = new WorkspaceService(zerno, profiles)
  const files = new FileService(zerno, relays, storage)
  const channels = new ChannelService(zerno, files)
  const database = new DatabaseService(zerno, storage)
  const service = new Service(
    zerno,
    profiles,
    workspaces,
    channels,
    database,
    relays
  )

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
                  <ErrorScreen
                    icon={<TriangleAlertIcon />}
                    title="Something went wrong"
                    description="The app hit an error it can't recover from. Reload it; everything you sent is kept."
                    actions={
                      <Button onClick={() => location.reload()}>
                        <RotateCwIcon />
                        Reload
                      </Button>
                    }
                    error={error}
                    canDeleteData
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
