import { showAppToast } from "@/components/app-toast"

// sw.js takes over as soon as a new build is installed, but this page keeps
// running the old one until it reloads
export async function registerServiceWorker() {
  const hadController = Boolean(navigator.serviceWorker.controller)
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController) return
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
