// @ts-check
/// <reference lib="webworker" />

// Filled in by serviceWorker() in vite.config.ts
/** @type {string[]} */
const ASSETS = []
const VERSION = ""

const CACHE = `zerno-${VERSION}`
const EMOJI_CACHE = "zerno-emoji"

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
    if (key === CACHE || key === EMOJI_CACHE) continue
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

/** @param {Request} request */
async function emoji(request) {
  const cache = await caches.open(EMOJI_CACHE)
  const cached = await cache.match(request)
  if (cached) return cached

  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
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

  if (url.pathname.startsWith("/emoji/")) {
    event.respondWith(emoji(request))
    return
  }

  /** @type {RequestInfo} */
  let fallback = request
  if (request.mode === "navigate") fallback = "/index.html"
  event.respondWith(networkFirst(request, fallback))
})
