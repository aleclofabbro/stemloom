/*
  The service worker: what makes stemloom installable and lets it open offline.

  It keeps the app's own files only. Requests to other origins (ElevenLabs' API,
  the video's frame) are never touched: they go to the network as without it,
  and nothing of the API, the key included, is ever stored here.

  - install: stores every file of this build (BUILD.files), under a cache named
    after the build, so a new build never mixes with an old one.
  - activate: deletes the caches of older builds.
  - a page (navigation): network first, so a new version shows up as soon as
    there is one; offline, the stored index.html.
  - any other file of the app: from the cache, else from the network (stored
    on the way, for a file of a newer build fetched by a page of an older one).

  No skipWaiting: a new worker waits until every window of the old version is
  closed, so an open page never loses the files of its own build.

  BUILD is not declared in this file: the build prepends it (vite.config.ts).
*/

type Build = {
  /** Changes with the content of any file of the build. */
  readonly version: string
  /** Paths relative to the worker's scope. */
  readonly files: readonly string[]
}

declare const BUILD: Build
declare const self: ServiceWorkerGlobalScope

const CACHE_PREFIX = 'stemloom-'
const cacheName = `${CACHE_PREFIX}${BUILD.version}`
const scopeUrl = (path: string): string => new URL(path, self.registration.scope).href
const indexUrl = scopeUrl('index.html')

const precache = async (): Promise<void> => {
  const cache = await caches.open(cacheName)
  await cache.addAll(BUILD.files.map(scopeUrl))
}

const deleteOlderBuilds = async (): Promise<void> => {
  const names = await caches.keys()
  await Promise.all(
    names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== cacheName).map((name) => caches.delete(name)),
  )
}

const fromNetworkElseIndex = async (request: Request): Promise<Response> => {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(cacheName)
      await cache.put(indexUrl, response.clone())
    }
    return response
  } catch (error) {
    const stored = await caches.match(indexUrl)
    if (stored !== undefined) return stored
    throw error
  }
}

const fromCacheElseNetwork = async (request: Request): Promise<Response> => {
  const stored = await caches.match(request)
  if (stored !== undefined) return stored
  const response = await fetch(request)
  if (response.status === 200) {
    const cache = await caches.open(cacheName)
    await cache.put(request, response.clone())
  }
  return response
}

const isAppFile = (request: Request): boolean =>
  request.method === 'GET' && request.url.startsWith(self.registration.scope)

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
})

self.addEventListener('activate', (event) => {
  event.waitUntil(deleteOlderBuilds().then(() => self.clients.claim()))
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (!isAppFile(request)) return
  event.respondWith(request.mode === 'navigate' ? fromNetworkElseIndex(request) : fromCacheElseNetwork(request))
})
