// What the use cases need from the outside world, as plain functions: the
// project store, a way to measure audio, ids and the clock. The browser wires
// IndexedDB and Web Audio in; tests wire in-memory stand-ins.

import type { ProjectStore } from '../adapters/storage/indexedDbStore.ts'
import type { StoredAudio } from '../adapters/storage/projectContents.ts'

/** What decoding tells about new audio before it enters the library. */
export type AudioMeasure =
  | { readonly type: 'audible'; readonly seconds: number }
  | { readonly type: 'silent' }
  | { readonly type: 'undecodable'; readonly message: string }

export type AppPorts = {
  readonly store: Pick<ProjectStore, 'appendFact' | 'appendFacts' | 'putAudio' | 'readAudio'>
  readonly measureAudio: (stored: StoredAudio) => Promise<AudioMeasure>
  readonly newId: () => string
  /** ISO 8601. */
  readonly now: () => string
}
