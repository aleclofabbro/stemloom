import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { openProjectStore } from './indexedDbStore.ts'
import { sampleFacts, sampleProject } from './sampleProject.ts'

// A fresh in-memory IndexedDB for every test.
const openStore = () => openProjectStore({ indexedDB: new IDBFactory() })

describe('openProjectStore', () => {
  it('reads the facts back in the order they were appended', async () => {
    const store = await openStore()
    for (const fact of sampleFacts) await store.appendFact(fact)
    expect(await store.readFacts()).toEqual(sampleFacts)
  })

  it('appends several facts in order, as one change', async () => {
    const store = await openStore()
    await store.appendFacts(sampleFacts)
    expect(await store.readFacts()).toEqual(sampleFacts)
  })

  it('keeps none of the facts of a change when one cannot be stored', async () => {
    const store = await openStore()
    const [first, second] = sampleFacts
    if (first === undefined || second === undefined) throw new Error('sample')
    await store.appendFact(first)
    // A function cannot be cloned into IndexedDB: the second request of the transaction fails.
    const unstorable = { ...second, at: (() => 'now') as unknown as string }
    await expect(store.appendFacts([second, unstorable, second])).rejects.toThrow()
    expect(await store.readFacts()).toEqual([first])
  })

  it('keeps audio bytes by id', async () => {
    const store = await openStore()
    const [sub] = sampleProject.audio
    if (sub === undefined) throw new Error('sample')
    await store.putAudio(sub)
    expect(await store.readAudio('audio-sub')).toEqual(sub.audio)
    expect(await store.readAudio('nothing')).toBeUndefined()
  })

  it('keeps the project across connections', async () => {
    const indexedDB = new IDBFactory()
    const first = await openProjectStore({ indexedDB })
    await first.replaceContents(sampleProject)
    first.close()
    const second = await openProjectStore({ indexedDB })
    const contents = await second.readContents()
    expect(contents.facts).toEqual(sampleProject.facts)
    expect(contents.audio.map(({ id }) => id).sort()).toEqual(sampleProject.audio.map(({ id }) => id).sort())
  })

  it('puts an imported project in place of the current one', async () => {
    const store = await openStore()
    await store.appendFact({ type: 'grid_edited', at: 'then', edit: { type: 'remove_track', path: [], trackId: 'x' } })
    await store.putAudio({ id: 'old', audio: { format: 'wav', bytes: new Uint8Array([1]) } })
    await store.replaceContents(sampleProject)
    expect(await store.readFacts()).toEqual(sampleFacts)
    expect(await store.readAudio('old')).toBeUndefined()
  })
})
