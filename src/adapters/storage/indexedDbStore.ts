// The project in the browser's IndexedDB: an append-only store of facts, in the
// order they happened, and a store of audio bytes by id. The IndexedDB factory
// comes in as a parameter: tests pass an in-memory one.
//
// IndexedDB failures (quota, a blocked upgrade) are faults of the browser, not
// outcomes of the domain: they reject the returned promise.

import type { AudioData } from '../../domain/generation.ts'
import type { AudioId } from '../../domain/fragment.ts'
import type { Fact } from '../../domain/facts.ts'
import { describePath } from './decode.ts'
import { decodeFacts } from './factsJson.ts'
import type { ProjectContents, StoredAudio } from './projectContents.ts'

export type ProjectStore = {
  readonly appendFact: (fact: Fact) => Promise<void>
  /** Several facts that make one change, in order: all of them are kept, or none. */
  readonly appendFacts: (facts: readonly Fact[]) => Promise<void>
  readonly readFacts: () => Promise<readonly Fact[]>
  readonly putAudio: (stored: StoredAudio) => Promise<void>
  readonly readAudio: (id: AudioId) => Promise<AudioData | undefined>
  readonly readContents: () => Promise<ProjectContents>
  /** Puts an imported project in place of this one, all at once. The only way facts go away. */
  readonly replaceContents: (contents: ProjectContents) => Promise<void>
  readonly close: () => void
}

export type OpenProjectStoreInput = { readonly indexedDB: IDBFactory; readonly name?: string }

export const openProjectStore = async ({
  indexedDB,
  name = 'stemloom',
}: OpenProjectStoreInput): Promise<ProjectStore> => {
  const database = await openDatabase({ indexedDB, name })
  const readFacts = async () => factsOf(await readAll({ database, store: 'facts' }))
  const readAllAudio = async () => (await readAll({ database, store: 'audio' })).map(storedAudioOf)
  const appendFacts = (facts: readonly Fact[]) =>
    write({
      database,
      stores: ['facts'],
      change: (store) => {
        facts.forEach((fact) => store('facts').add(fact))
      },
    })
  return {
    appendFact: (fact) => appendFacts([fact]),
    appendFacts,
    readFacts,
    putAudio: (stored) =>
      write({ database, stores: ['audio'], change: (store) => store('audio').put(audioRecordOf(stored)) }),
    readAudio: async (id) => {
      const record: unknown = await settled(database.transaction('audio').objectStore('audio').get(id))
      return record === undefined ? undefined : storedAudioOf(record).audio
    },
    readContents: async () => ({ facts: await readFacts(), audio: await readAllAudio() }),
    replaceContents: ({ facts, audio }) =>
      write({
        database,
        stores: ['facts', 'audio'],
        change: (store) => {
          store('facts').clear()
          store('audio').clear()
          facts.forEach((fact) => store('facts').add(fact))
          audio.forEach((stored) => store('audio').put(audioRecordOf(stored)))
        },
      }),
    close: () => {
      database.close()
    },
  }
}

// --- the database --------------------------------------------------------------------------

const schemaVersion = 1

type StoreName = 'facts' | 'audio'

const openDatabase = ({ indexedDB, name }: { readonly indexedDB: IDBFactory; readonly name: string }) => {
  const request = indexedDB.open(name, schemaVersion)
  request.onupgradeneeded = () => {
    // Facts get increasing keys: reading them back gives the order they were appended in.
    request.result.createObjectStore('facts', { autoIncrement: true })
    request.result.createObjectStore('audio', { keyPath: 'id' })
  }
  return settled(request)
}

type WriteInput = {
  readonly database: IDBDatabase
  readonly stores: readonly StoreName[]
  /** Makes the requests; the write is done when the whole transaction is. */
  readonly change: (store: (name: StoreName) => IDBObjectStore) => void
}

// One transaction: a request that cannot even be made undoes the ones before it.
const write = ({ database, stores, change }: WriteInput): Promise<void> => {
  const transaction = database.transaction(stores, 'readwrite')
  const done = completed(transaction)
  try {
    change((name) => transaction.objectStore(name))
  } catch (error) {
    transaction.abort()
    // The abort rejects the transaction; what the caller hears is why it was aborted.
    return done.catch(() => undefined).then(() => Promise.reject(asError(error)))
  }
  return done
}

const asError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)))

const readAll = ({ database, store }: { readonly database: IDBDatabase; readonly store: StoreName }) =>
  settled<unknown[]>(database.transaction(store).objectStore(store).getAll())

const settled = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => {
      resolve(request.result)
    }
    request.onerror = () => {
      reject(request.error ?? new Error('IndexedDB request failed.'))
    }
  })

const completed = (transaction: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    transaction.oncomplete = () => {
      resolve()
    }
    transaction.onerror = () => {
      reject(transaction.error ?? new Error('IndexedDB transaction failed.'))
    }
    transaction.onabort = () => {
      reject(transaction.error ?? new Error('IndexedDB transaction aborted.'))
    }
  })

// --- records -----------------------------------------------------------------------------------

type AudioRecord = { readonly id: AudioId; readonly format: AudioData['format']; readonly bytes: Uint8Array }

const audioRecordOf = ({ id, audio }: StoredAudio): AudioRecord => ({ id, format: audio.format, bytes: audio.bytes })

// Records written by this module: a different shape means a broken database, not a user mistake.
const storedAudioOf = (record: unknown): StoredAudio => {
  const { id, format, bytes } = record as Partial<AudioRecord>
  if (typeof id !== 'string' || (format !== 'mp3' && format !== 'wav') || !(bytes instanceof Uint8Array))
    throw new Error('An audio record in IndexedDB is not readable.')
  return { id, audio: { format, bytes } }
}

const factsOf = (records: readonly unknown[]): readonly Fact[] => {
  const decoded = decodeFacts(records)
  if (decoded.type === 'failed')
    throw new Error(
      `A fact in IndexedDB is not readable: ${describePath(decoded.error.path)} should be ${decoded.error.expected}.`,
    )
  return decoded.value
}
