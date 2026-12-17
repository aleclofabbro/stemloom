import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment, type FragmentMetadata } from './fragment.ts'
import { readKey } from './key.ts'
import { declared } from './known.ts'
import { importedTwin, noFilter, searchLibrary, tagRenamedInFilter, type LibraryFilter } from './library.ts'

const fragment = (id: string, name: string, metadata: Partial<FragmentMetadata>): Fragment => ({
  id,
  name,
  origin: { type: 'imported', fileName: `${name}.wav` },
  audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: 4 },
  metadata: { ...unknownMetadata, ...metadata },
  addedAt: '2026-12-13T10:00:00Z',
  tags: [],
})

const am = readKey('Am')
const em = readKey('Em')
const c = readKey('Cmaj')
if (am === undefined || em === undefined || c === undefined) throw new Error('keys')

const by = 'file_name'

const fragments = [
  fragment('sub', 'Drill Sub', {
    bpm: declared({ value: 90, by }),
    key: declared({ value: am, by }),
    instrument: declared({ value: 'sub', by }),
  }),
  fragment('keys', 'Warm Keys', {
    bpm: declared({ value: 120, by: 'brief' }),
    key: declared({ value: c, by: 'brief' }),
    instrument: declared({ value: 'keys', by: 'brief' }),
  }),
  fragment('pad', 'Dark Pad', {
    key: declared({ value: em, by }),
    instrument: declared({ value: 'pad', by }),
    genre: declared({ value: 'lo-fi', by: 'user' }),
    meter: declared({ value: { beats: 6, unit: 8 }, by: 'user' }),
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

  it('finds a tag as text', () => {
    const tagged: Fragment = { ...fragment('tagged', 'Plain', {}), tags: ['pack/lofi vol1'] }
    expect(searchLibrary({ fragments: [...fragments, tagged], filter: { text: 'lofi vol1' } }).map(({ id }) => id)).toEqual(['tagged'])
  })

  it('finds what the generator said of a section: its title and description', () => {
    const described: Fragment = {
      ...fragment('described', 'Plain', {}),
      generatorDescription: { from: 'detailed', title: 'Dusty Keys', description: 'Mellow Rhodes chords.', genres: [], styles: [] },
    }
    const found = (text: string) => searchLibrary({ fragments: [...fragments, described], filter: { text } }).map(({ id }) => id)
    expect(found('dusty')).toEqual(['described'])
    expect(found('rhodes chords')).toEqual(['described'])
  })

  it('filters by instrument and combines filters', () => {
    expect(ids({ instrument: 'Keys' })).toEqual(['keys'])
    expect(ids({ key: c, bpmRange: { min: 80, max: 100 } })).toEqual(['sub'])
  })
})

describe('searchLibrary, by tags, meter and kind', () => {
  const tagged = (id: string, tags: readonly string[], seconds = 4): Fragment => ({
    ...fragment(id, id, {}),
    audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: seconds },
    tags,
  })
  const pool = [
    tagged('a', ['dark', 'pack/one']),
    tagged('b', ['dark', 'pack/two']),
    tagged('c', ['bright', 'pack/one']),
    tagged('d', []),
  ]
  const found = (filter: LibraryFilter, from: readonly Fragment[] = pool) => searchLibrary({ fragments: from, filter }).map(({ id }) => id)

  it('keeps fragments with all the tags asked', () => {
    expect(found({ tags: { all: ['dark'], any: [], none: [] } })).toEqual(['a', 'b'])
    expect(found({ tags: { all: ['dark', 'pack/one'], any: [], none: [] } })).toEqual(['a'])
  })

  it('keeps fragments with one of the tags asked', () => {
    expect(found({ tags: { all: [], any: ['pack/two', 'bright'], none: [] } })).toEqual(['b', 'c'])
  })

  it('leaves out fragments with a tag excluded, untagged ones kept', () => {
    expect(found({ tags: { all: [], any: [], none: ['dark'] } })).toEqual(['c', 'd'])
  })

  it('combines the three', () => {
    expect(found({ tags: { all: ['pack/one'], any: ['dark', 'bright'], none: ['bright'] } })).toEqual(['a'])
  })

  it('lets everything through with empty tag lists', () => {
    expect(found({ tags: { all: [], any: [], none: [] } })).toEqual(['a', 'b', 'c', 'd'])
  })

  it('filters by meter, an unknown one read as 4/4', () => {
    expect(ids({ meter: { beats: 6, unit: 8 } })).toEqual(['pad'])
    expect(ids({ meter: { beats: 4, unit: 4 } })).toEqual(['sub', 'keys'])
  })

  it('filters by kind, read from the length', () => {
    const lengths = [tagged('hit', [], 0.3), tagged('loop', [], 4), tagged('song', [], 180)]
    expect(found({ kind: 'loop' }, lengths)).toEqual(['loop'])
    expect(found({ kind: 'one_shot' }, lengths)).toEqual(['hit'])
    expect(found({ kind: 'long' }, lengths)).toEqual(['song'])
  })
})

describe('searchLibrary, every word the row shows', () => {
  const demo: Fragment = { ...fragment('demo', 'Four on the floor', { instrument: declared({ value: 'drums', by: 'demo' }) }), origin: { type: 'demo' } }
  const stem: Fragment = { ...fragment('stem', 'Song · vocals', {}), origin: { type: 'stem_of', parentId: 'x', stemName: 'vocals' } }
  const all = [...fragments, demo, stem]
  const found = (text: string) => searchLibrary({ fragments: all, filter: { text } }).map(({ id }) => id)

  it('finds the origin badges', () => {
    expect(found('imported')).toEqual(['sub', 'keys', 'pad'])
    expect(found('demo')).toEqual(['demo'])
    expect(found('stem')).toEqual(['stem'])
  })

  it('finds the tempo and the bars as the row writes them', () => {
    // 4 s: 2 bars at 120 BPM, and 1.5 bars at 90, played as 2.
    expect(found('120 bpm')).toEqual(['keys'])
    expect(found('2 bars')).toEqual(['sub', 'keys'])
  })

  it('finds a meter when one is known', () => {
    expect(found('6/8')).toEqual(['pad'])
  })
})

describe('importedTwin', () => {
  it('knows a file brought in again by its name and length', () => {
    expect(importedTwin({ library: fragments, fileName: 'Drill Sub.wav', audibleSeconds: 4.0004 })?.id).toBe('sub')
    expect(importedTwin({ library: fragments, fileName: 'Drill Sub.wav', audibleSeconds: 5 })).toBeUndefined()
    expect(importedTwin({ library: fragments, fileName: 'Other.wav', audibleSeconds: 4 })).toBeUndefined()
  })
})

describe('tagRenamedInFilter', () => {
  it('asks for the new name under the rule of the old, each tag once', () => {
    const filter: LibraryFilter = { genre: 'lo-fi', tags: { all: ['drums', 'beats'], any: ['dark'], none: [] } }
    expect(tagRenamedInFilter({ filter, from: 'drums', to: 'beats' })).toEqual({
      genre: 'lo-fi',
      tags: { all: ['beats'], any: ['dark'], none: [] },
    })
  })

  it('gives back the same filter when it does not name the tag', () => {
    const filter: LibraryFilter = { tags: { all: ['dark'], any: [], none: [] } }
    expect(tagRenamedInFilter({ filter, from: 'drums', to: 'beats' })).toBe(filter)
    expect(tagRenamedInFilter({ filter: noFilter, from: 'drums', to: 'beats' })).toBe(noFilter)
  })
})
