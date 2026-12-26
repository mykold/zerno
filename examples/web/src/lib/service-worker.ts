import { showAppToast } from "@/components/app-toast"

// Pages come from the server first, so this one can be of the new build before
// sw.js has it. By then only the newest build is left in the cache
async function isNewestBuild() {
  return Boolean(await caches.match(new URL(import.meta.url).pathname))
}

// sw.js takes over as soon as a new build is installed, but this page keeps
// running the old one until it reloads
export async function registerServiceWorker() {
  const hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener("controllerchange", async () => {
    if (!hadController || (await isNewestBuild())) return
    showAppToast({
      id: "update",
      title: "Update zerno-web",
      description: "A new version is ready",
      action: { label: "Reload", onClick: () => location.reload() },
    })
  })

  const registration = await navigator.serviceWorker.register("/sw.js")

  // An installed app is rarely reloaded, so the browser seldom checks sw.js
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return
    registration.update().catch(console.error)
  })
}
