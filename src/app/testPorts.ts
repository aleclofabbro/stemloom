// In-memory ports for the use-case tests: fake IndexedDB, WAV lengths read
// from the header (a WAV of zeros is silent), counting ids and a fixed clock.

import { IDBFactory } from 'fake-indexeddb'
import { decodeWav, wavDurationSeconds } from '../adapters/audio/wav.ts'
import { openProjectStore, type ProjectStore } from '../adapters/storage/indexedDbStore.ts'
import type { AppPorts, AudioMeasure } from './ports.ts'

export const testPorts = async (): Promise<AppPorts & { readonly store: ProjectStore }> => {
  const store = await openProjectStore({ indexedDB: new IDBFactory() })
  let nextId = 0
  return {
    store,
    measureAudio: ({ audio }): Promise<AudioMeasure> => {
      const seconds = audio.format === 'wav' ? wavDurationSeconds(audio.bytes) : undefined
      if (seconds === undefined) return Promise.resolve({ type: 'undecodable', message: 'Not a WAV.' })
      const silent = seconds === 0 || decodeWav(audio.bytes)?.channels.every((samples) => samples.every((sample) => sample === 0)) === true
      return Promise.resolve(silent ? { type: 'silent' } : { type: 'audible', seconds })
    },
    newId: () => `id-${String(++nextId)}`,
    now: () => '2026-12-13T10:00:00.000Z',
  }
}
