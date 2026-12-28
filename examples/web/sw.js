// @ts-check
/// <reference lib="webworker" />

// Filled in by serviceWorker() in vite.config.ts
/** @type {string[]} */
const ASSETS = []
const VERSION = ""

const CACHE = `zerno-${VERSION}`
// What the page tells about the settings, a worker cannot read them. The name is
// also in src/hooks/notifications.ts
const SETTINGS_CACHE = "zerno-settings"

const sw = /** @type {ServiceWorkerGlobalScope} */ (
  /** @type {unknown} */ (self)
)

/** @param {string} url */
async function precache(url) {
  const cache = await caches.open(CACHE)

  /** @type {Response | undefined} */
  let response
  if (url.startsWith("/assets/")) response = await caches.match(url)
  if (!response) response = await fetch(url, { cache: "no-cache" })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)

  await cache.put(url, response)
}

async function install() {
  await Promise.all(ASSETS.map(precache))
  await sw.skipWaiting()
}

async function activate() {
  const keys = await caches.keys()
  for (const key of keys) {
    if (key === CACHE || key === SETTINGS_CACHE) continue
    await caches.delete(key)
  }
  await sw.clients.claim()
}

/** @param {Request} request */
async function cacheFirst(request) {
  const cached = await caches.match(request)
  if (cached) return cached
  return fetch(request)
}

/**
 * @param {Request} request
 * @param {RequestInfo} fallback
 */
async function networkFirst(request, fallback) {
  try {
    return await fetch(request)
  } catch (error) {
    const cached = await caches.match(fallback, { cacheName: CACHE })
    if (!cached) throw error
    return cached
  }
}

sw.addEventListener("install", (event) => {
  event.waitUntil(install())
})

sw.addEventListener("activate", (event) => {
  event.waitUntil(activate())
})

/** @param {Notification} notification */
async function openNotification(notification) {
  const path = notification.data?.path ?? "/"
  const [client] = await sw.clients.matchAll({ type: "window" })
  if (!client) {
    await sw.clients.openWindow(path)
    return
  }
  await client.focus()
  client.postMessage({ type: "open", path })
}

/** @returns {Promise<{ showsText: boolean, sound: boolean }>} */
async function readSettings() {
  const response = await caches.match("/push", { cacheName: SETTINGS_CACHE })
  if (!response) return { showsText: false, sound: true }
  return response.json()
}

/** @param {PushEvent & { notification?: Notification }} event */
async function showPush(event) {
  // An iPhone gives the notification that it would show by itself, others the
  // whole message. See toPayload() in src/service/push.ts
  const proposed = event.notification ?? event.data?.json().notification
  const { title, body, path, tag } = proposed.data
  const windows = await sw.clients.matchAll({ type: "window" })
  // The page tells about it by itself
  const isOpen = windows.some((client) => client.visibilityState === "visible")
  // An iPhone shows it anyway
  if (isOpen && !event.notification) return

  const { showsText, sound } = await readSettings()
  /** @type {NotificationOptions & { navigate: string }} */
  const options = {
    body: showsText ? body : "New message",
    tag,
    silent: !sound || isOpen,
    icon: "/icon-192.png",
    data: { path },
    // Without it an iPhone takes the one that it has
    navigate: new URL(path, sw.location.origin).href,
  }
  await sw.registration.showNotification(title, options)
  if (!isOpen) return
  const shown = await sw.registration.getNotifications({ tag })
  for (const notification of shown) notification.close()
}

sw.addEventListener("push", (event) => {
  event.waitUntil(showPush(event))
})

sw.addEventListener("notificationclick", (event) => {
  event.notification.close()
  event.waitUntil(openNotification(event.notification))
})

sw.addEventListener("fetch", (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== "GET") return
  if (url.origin !== sw.location.origin) return

  if (url.pathname.startsWith("/assets/")) {
    event.respondWith(cacheFirst(request))
    return
  }

  /** @type {RequestInfo} */
  let fallback = request
  if (request.mode === "navigate") fallback = "/index.html"
  event.respondWith(networkFirst(request, fallback))
})
