import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment, type FragmentMetadata } from './fragment.ts'
import { declaredKey, readKey } from './key.ts'
import { searchLibrary, type LibraryFilter } from './library.ts'

const fragment = (id: string, name: string, metadata: Partial<FragmentMetadata>): Fragment => ({
  id,
  name,
  origin: { type: 'imported', fileName: `${name}.wav` },
  audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: 4 },
  metadata: { ...unknownMetadata, ...metadata },
  addedAt: '2026-12-13T10:00:00Z',
})

const am = readKey('Am')
const em = readKey('Em')
const c = readKey('Cmaj')
if (am === undefined || em === undefined || c === undefined) throw new Error('keys')

const fragments = [
  fragment('sub', 'Drill Sub', { bpm: { type: 'declared', bpm: 90, source: 'file_name' }, key: declaredKey(am), instrument: 'sub' }),
  fragment('keys', 'Warm Keys', { bpm: { type: 'declared', bpm: 120, source: 'brief' }, key: declaredKey(c), instrument: 'keys' }),
  fragment('pad', 'Dark Pad', {
    key: declaredKey(em),
    instrument: 'pad',
    genre: { type: 'declared', genre: 'lo-fi', source: 'manual' },
  }),
]

const ids = (filter: LibraryFilter) => searchLibrary({ fragments, filter }).map(({ id }) => id)

describe('searchLibrary', () => {
  it('lets everything through without filters', () => {
    expect(ids({})).toEqual(['sub', 'keys', 'pad'])
  })

  it('finds every word of the text, in any field', () => {
    expect(ids({ text: 'drill' })).toEqual(['sub'])
    expect(ids({ text: 'PAD em' })).toEqual(['pad'])
    expect(ids({ text: 'wav' })).toEqual(['sub', 'keys', 'pad'])
    expect(ids({ text: 'drill keys' })).toEqual([])
  })

  it('filters by tempo range, leaving out unknown tempos', () => {
    expect(ids({ bpmRange: { min: 85, max: 125 } })).toEqual(['sub', 'keys'])
    expect(ids({ bpmRange: { min: 100, max: 130 } })).toEqual(['keys'])
  })

  it('filters by key, relative keys included', () => {
    expect(ids({ key: c })).toEqual(['sub', 'keys'])
    expect(ids({ key: em })).toEqual(['pad'])
  })

  it('filters by genre, leaving out unknown genres, and finds the genre as text', () => {
    expect(ids({ genre: 'Lo-Fi' })).toEqual(['pad'])
    expect(ids({ genre: 'house' })).toEqual([])
    expect(ids({ text: 'lo-fi' })).toEqual(['pad'])
  })

  it('filters by instrument and combines filters', () => {
    expect(ids({ instrument: 'Keys' })).toEqual(['keys'])
    expect(ids({ key: c, bpmRange: { min: 80, max: 100 } })).toEqual(['sub'])
  })
})
