// Asking the browser, once, to keep the project's data: without it Safari may
// clear a site's storage after a week without visits.

import { useEffect, useState } from 'preact/hooks'

export type StoragePersistence =
  | { readonly type: 'asking' }
  | { readonly type: 'persistent' }
  /** Kept as long as the browser likes: exporting the project is the safe copy. */
  | { readonly type: 'best_effort' }
  | { readonly type: 'unsupported' }

export const useStoragePersistence = (): StoragePersistence => {
  const [persistence, setPersistence] = useState<StoragePersistence>({ type: 'asking' })
  useEffect(() => {
    void askToPersist().then(setPersistence)
  }, [])
  return persistence
}

const askToPersist = async (): Promise<StoragePersistence> => {
  // Missing outside secure contexts.
  if (!('storage' in navigator) || typeof navigator.storage.persist !== 'function') return { type: 'unsupported' }
  const persistent = (await navigator.storage.persisted()) || (await navigator.storage.persist())
  return persistent ? { type: 'persistent' } : { type: 'best_effort' }
}
