import {
  StrictMode,
  Suspense,
  useCallback,
  useState,
  useSyncExternalStore,
} from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import useSound from "use-sound"

import "./forget-v2.ts" // TODO(v2)
import "@automerge/subduction"
import "@keyhive/keyhive"
import { initializeWasm } from "@automerge/automerge/slim"
import automergeWasmUrl from "@automerge/automerge/automerge.wasm?url"
import { Repo, type AutomergeUrl } from "@automerge/automerge-repo"
import { setKeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"
import { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { IndexedDBStorageAdapter } from "@automerge/automerge-repo-subduction-storage-indexeddb"
import { Zerno, fromBase64, loadBackend } from "zerno-core"

import "./index.css"
import {
  changeSettings,
  onSettingsChange,
  defaultSettings,
  resetSettings,
  settings,
  settingsError,
} from "./settings.ts"
import { deletePendingStorage } from "./delete-data.ts"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { AppContextProvider } from "@/app-context.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import { Service, type AccountProblem } from "./service"
import { ZernoProvider } from "zerno-react"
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
import { useChannelUrls, useReplacedChannels } from "@/hooks/channels"
import { useCompact, useEraseRemoved, useMigrate } from "@/hooks/database"
import { useOpenedPaths, useSettleInvites } from "@/hooks/links"
import { OnlineProvider } from "@/hooks/presence"
import {
  ProfilesProvider,
  useMarkDevice,
  useShareProfile,
} from "@/hooks/accounts"
import {
  useJoinNotifications,
  useMessageNotifications,
} from "@/hooks/notifications"
import { useInstallToast } from "@/hooks/install"
import { openInOtherTab } from "@/lib/other-tab.ts"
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
  const backend = await loadBackend({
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
  /** Why the account that was here does not open */
  problem?: AccountProblem
}

export function AppProvider({
  children,
  service,
  storageKey,
  problem: initialProblem,
}: AppProviderProps) {
  useInstallToast()
  const isNotified = useSyncExternalStore(
    onSettingsChange,
    () => settings.sound || settings.notifications
  )

  const [workspaceUrl, setWorkspaceUrl] = useState(
    initialProblem
      ? null
      : (localStorage.getItem(storageKey) as AutomergeUrl | null)
  )

  const [problem, setProblem] = useState(initialProblem)
  const closeRemoved = useCallback(() => {
    setWorkspaceUrl(null)
    setProblem("removed")
  }, [])

  const openWorkspace = useCallback(
    (url: AutomergeUrl) => {
      localStorage.setItem(storageKey, url)
      setWorkspaceUrl(url)
      setProblem(undefined)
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
        problem={problem}
        onCreate={createAccount}
        onLinked={openWorkspace}
      />
    )
  }
  return (
    <AppContextProvider
      workspaceUrl={workspaceUrl}
      service={service}
      onRemoved={closeRemoved}
    >
      <ProfilesProvider>
        <OnlineProvider>
          {children}
          <LinkDeviceDialog />
          <JoinChannelDialog />
          <Background />
          <AccountDefaults hasSkipped={hasSkipped} />
          <Tour />
          {isNotified && <MessageNotifications />}
        </OnlineProvider>
      </ProfilesProvider>
    </AppContextProvider>
  )
}

function Background() {
  useCompact()
  useMigrate()
  useEraseRemoved()
  useReplacedChannels()
  useSettleInvites()
  useShareProfile()
  useMarkDevice()
  useJoinNotifications()
  useOpenedPaths()
  return null
}

// Per channel, since on a phone the sidebar that loads them is often closed
function MessageNotifications() {
  const urls = useChannelUrls()
  const [play] = useSound("/notification.mp3", { interrupt: true })
  return urls.map((url) => (
    <ChannelNotifications key={url} url={url} play={play} />
  ))
}

interface ChannelNotificationsProps {
  url: AutomergeUrl
  play: () => void
}

function ChannelNotifications({ url, play }: ChannelNotificationsProps) {
  useMessageNotifications(url, play)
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
    const show = (title: string, description: string) =>
      root.render(
        <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
          <ErrorScreen
            icon={<AppWindowIcon />}
            title={title}
            description={description}
            actions={
              <Button variant="outline" onClick={() => location.reload()}>
                <RotateCwIcon />
                Reload
              </Button>
            }
          />
        </ThemeProvider>
      )
    show(
      "Zerno is open in another tab",
      "It runs in one tab at a time. Keep using the other tab, or close it and this one opens by itself."
    )
    const path = location.pathname + location.search + location.hash
    if (path !== "/") {
      openInOtherTab(path).then(() =>
        show(
          "The link is open in your other tab",
          "Zerno runs in one tab at a time, so you can close this one."
        )
      )
    }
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
  const service = new Service({ zerno, relays, storage })
  const workspaceUrl = localStorage.getItem(WORKSPACE_STORAGE_KEY)
  let problem: AccountProblem | undefined
  if (workspaceUrl) {
    problem = await service.accountProblem(workspaceUrl as AutomergeUrl)
  }

  root.render(
    <StrictMode>
      <ZernoProvider zerno={zerno}>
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
              <BrowserRouter>
                <AppProvider
                  service={service}
                  storageKey={WORKSPACE_STORAGE_KEY}
                  problem={problem}
                >
                  <AppRouter />
                </AppProvider>
              </BrowserRouter>
            </ErrorBoundary>
          </ThemeProvider>
        </Suspense>
      </ZernoProvider>
    </StrictMode>
  )
}

main().catch(console.error)
