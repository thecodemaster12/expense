// Offline shell for the installed app. Caches only the app itself (page, scripts, styles, fonts, icons).
// Never caches /api or /cdn-cgi: money data always comes live from the server, behind the login.
const CACHE = 'shompod-shell-v1'
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png']
const MAX_ENTRIES = 80 // old hashed assets from earlier deploys get trimmed

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function put(request, response) {
  const cache = await caches.open(CACHE)
  await cache.put(request, response)
  const keys = await cache.keys()
  for (const old of keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES))) await cache.delete(old)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/cdn-cgi/')) return

  if (request.mode === 'navigate') {
    // Network first, so a new deploy (and the login check) always wins; the cached page only when offline.
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) event.waitUntil(put('/', response.clone()))
          return response
        })
        .catch(() => caches.match('/')),
    )
    return
  }

  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/')) {
    // Hashed file names never change content: cache first.
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((response) => {
            if (response.ok) event.waitUntil(put(request, response.clone()))
            return response
          }),
      ),
    )
  }
})
