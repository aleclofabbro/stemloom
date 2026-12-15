/*
  Registers the service worker (src/sw/serviceWorker.ts, built to sw.js), which
  makes the app installable and lets it open offline. Built app only: in dev,
  Vite serves the files and a worker would keep stale ones. A browser without
  service workers, or a failed registration, leaves the app as it was: online,
  in a tab.
*/

export const registerServiceWorker = (): void => {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
  })
}
