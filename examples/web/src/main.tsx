import { StrictMode, Suspense } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"

import "./upgrades/forget-v2.ts"
import "@automerge/subduction"
import "@keyhive/keyhive"
import { initializeWasm } from "@automerge/automerge/slim"
import automergeWasmUrl from "@automerge/automerge/automerge.wasm?url"
import { Repo, type AutomergeUrl } from "@automerge/automerge-repo"
import { setKeyhiveLogLevel } from "@automerge/automerge-repo-keyhive"
import { WebSocketNetworkAdapter } from "@automerge/automerge-repo-subduction-network-websocket"
import { Zerno, fromBase64, loadBackend } from "zerno-core"
import { ZernoProvider } from "zerno-react"

import "./index.css"
import { AppProvider } from "@/app-provider.tsx"
import { AppRouter } from "@/app-router.tsx"
import { AppSkeleton } from "@/components/app-skeleton.tsx"
import { ErrorBoundary } from "@/components/error-boundary.tsx"
import { OnboardingSkeleton } from "@/components/onboarding.tsx"
import {
  BrokenSettings,
  CouldNotStart,
  Crashed,
  LinkOpenedInOtherTab,
  OpenInOtherTab,
} from "@/components/start-screens.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { Toaster } from "@/components/ui/sonner.tsx"
import { deletePendingStorage } from "@/delete-data.ts"
import { openInOtherTab } from "@/lib/other-tab.ts"
import { registerServiceWorker } from "@/lib/service-worker.ts"
import { followVisibleArea } from "@/lib/visible-area.ts"
import { openStorage } from "@/open-storage.ts"
import { Service, type AccountProblem } from "@/service"
import { onSettingsChange, settings, settingsError } from "@/settings.ts"

const STORAGE_KEY = "zerno"
const WORKSPACE_STORAGE_KEY = "zerno-web.workspace-url"

// Started on import, so it downloads and compiles while storage is cleaned up
const wasmReady = initializeWasm(automergeWasmUrl)

const root = createRoot(document.getElementById("root")!)

function render(children: React.ReactNode) {
  root.render(
    <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
      {children}
    </ThemeProvider>
  )
}

function applyScale() {
  document.documentElement.style.fontSize = `${settings.scale}%`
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

/** Gives the link of this tab to the other one, and waits until it closes */
function leaveToOtherTab() {
  render(<OpenInOtherTab />)
  const path = location.pathname + location.search + location.hash
  if (path !== "/") {
    openInOtherTab(path).then(() => render(<LinkOpenedInOtherTab />))
  }
  // The lock frees up once the other tab closes
  navigator.locks.request(STORAGE_KEY, () => location.reload())
}

/** Next to the relay, or in the dev server of this page */
function nextToRelay(path: string): string[] {
  const urls = settings.relay.endpoints.map(
    (url) => new URL(path, url.replace(/^ws/, "http")).href
  )
  urls.push(new URL(path, location.origin).href)
  return urls
}

async function createService(): Promise<Service> {
  await wasmReady
  setKeyhiveLogLevel(settings.keyhiveLogs)

  const relays: WebSocketNetworkAdapter[] = []
  for (const url of settings.relay.endpoints) {
    relays.push(new WebSocketNetworkAdapter(url))
  }
  const storage = await openStorage(STORAGE_KEY)
  const backend = await loadBackend({
    storage,
    network: relays,
    relays: [fromBase64(settings.relay.key)],
  })
  const zerno = new Zerno({ repo: new Repo({ backend }), backend })
  return new Service({
    zerno,
    relays,
    storage,
    proxyUrls: nextToRelay("/push"),
    storeUrls: nextToRelay("/files"),
    allowsStore: (url) => settings.fileStores[url] === true,
    allowsDirect: () => settings.sendsDirectly,
  })
}

function renderApp(service: Service, problem: AccountProblem | undefined) {
  root.render(
    <StrictMode>
      <ZernoProvider zerno={service.zerno}>
        {/* Around the skeleton too, the settings open from it */}
        <ThemeProvider defaultTheme="dark" storageKey="zerno-web.theme">
          <Suspense fallback={<AppSkeleton />}>
            {/* Clear of the header and of the bar at the bottom */}
            <Toaster
              position="top-center"
              offset={{ top: "3.5rem" }}
              mobileOffset={{ top: "3.5rem", bottom: "4.75rem" }}
            />
            {/* Anything thrown while rendering ends here, not in a white page */}
            <ErrorBoundary fallback={(error) => <Crashed error={error} />}>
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
          </Suspense>
        </ThemeProvider>
      </ZernoProvider>
    </StrictMode>
  )
}

async function main() {
  const workspaceUrl = localStorage.getItem(
    WORKSPACE_STORAGE_KEY
  ) as AutomergeUrl | null
  render(workspaceUrl ? <AppSkeleton /> : <OnboardingSkeleton />)

  if (settingsError) {
    render(<BrokenSettings error={settingsError} />)
    throw settingsError
  }

  // automerge-repo 3 takes one live backend per database, a second tab would
  // corrupt it
  if (!(await holdStorageLock())) {
    leaveToOtherTab()
    return
  }
  await deletePendingStorage(STORAGE_KEY)

  let service: Service
  try {
    service = await createService()
  } catch (error) {
    render(<CouldNotStart error={error} />)
    throw error
  }

  service.largeFiles.tidy().catch(console.error)

  let problem: AccountProblem | undefined
  if (workspaceUrl) problem = await service.accountProblem(workspaceUrl)
  renderApp(service, problem)
}

applyScale()
onSettingsChange(applyScale)
followVisibleArea()
if (import.meta.env.ENVIRONMENT === "production") {
  registerServiceWorker().catch(console.error)
}
main().catch(console.error)
