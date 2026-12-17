import { describe, expect, it } from 'vitest'
import { foldFacts, type Fact, type FragmentEntry } from './facts.ts'
import { unknownMetadata } from './fragment.ts'
import {
  colorOfName,
  colorOfTag,
  groupedTags,
  groupOfTag,
  packTagOf,
  retagged,
  tagColors,
  tagNamed,
  tagRenaming,
  tagsInLibrary,
} from './tags.ts'

describe('tagNamed', () => {
  it('writes a name one way: lower case, single spaces, nothing blank around slashes', () => {
    expect(tagNamed('  Pack / LoFi  Vol1 ')).toBe('pack/lofi vol1')
    expect(tagNamed('Favourites')).toBe('favourites')
    expect(tagNamed('a//b/')).toBe('a/b')
  })

  it('names nothing when nothing is left', () => {
    expect(tagNamed('')).toBeUndefined()
    expect(tagNamed('  / ')).toBeUndefined()
  })
})

describe('packTagOf', () => {
  it('tags the files of a dropped folder with the folder', () => {
    expect(packTagOf('Lofi Vol1')).toBe('pack/lofi vol1')
    expect(packTagOf('  ')).toBeUndefined()
  })
})

describe('groups', () => {
  it('groups a tag under what comes before its first slash', () => {
    expect(groupOfTag('pack/lofi vol1')).toBe('pack')
    expect(groupOfTag('pack/a/b')).toBe('pack')
    expect(groupOfTag('drums')).toBeUndefined()
  })

  it('lists the ungrouped first, then each group in order, each tag once', () => {
    expect(groupedTags(['pack/b', 'zeta', 'mood/dark', 'pack/a', 'alpha', 'pack/a'])).toEqual([
      { group: undefined, tags: ['alpha', 'zeta'] },
      { group: 'mood', tags: ['mood/dark'] },
      { group: 'pack', tags: ['pack/a', 'pack/b'] },
    ])
  })
})

describe('colours', () => {
  it('gives a name the same colour every time, one of the palette', () => {
    expect(colorOfName('pack/lofi vol1')).toBe(colorOfName('pack/lofi vol1'))
    expect(tagColors).toContain(colorOfName('drums'))
  })

  it('spreads names over the palette', () => {
    const names = Array.from({ length: 64 }, (_, i) => `tag ${String(i)}`)
    expect(new Set(names.map(colorOfName)).size).toBe(tagColors.length)
  })

  it('prefers a colour picked by hand to the one of the name', () => {
    const picked = colorOfName('drums') === 3 ? 4 : 3
    expect(colorOfTag({ tag: 'drums', colors: { drums: picked } })).toBe(picked)
    expect(colorOfTag({ tag: 'bass', colors: { drums: picked } })).toBe(colorOfName('bass'))
  })
})

describe('retagged', () => {
  it('takes off, then puts on, each tag once in the order it came', () => {
    expect(retagged({ tags: ['a', 'b'], add: ['c', 'a'], remove: ['b'] })).toEqual(['a', 'c'])
    expect(retagged({ tags: [], add: ['x'], remove: ['x'] })).toEqual(['x'])
  })
})

const entry = (id: string): FragmentEntry => ({
  id,
  name: id,
  audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: 4 },
  metadata: unknownMetadata,
})

const library: readonly Fact[] = ['a', 'b', 'c'].map((id) => ({ type: 'demo_loop_added', at: 't0', fragment: entry(id), tags: [] }))

const tagsOf = (facts: readonly Fact[]): Record<string, readonly string[]> =>
  Object.fromEntries(foldFacts(facts).library.map(({ id, tags }) => [id, tags]))

const changed = (at: string, fragmentIds: readonly string[], add: readonly string[], remove: readonly string[] = []): Fact => ({
  type: 'fragment_tags_changed',
  at,
  fragmentIds,
  add,
  remove,
})

describe('fragment_tags_changed', () => {
  it('starts every fragment with no tags', () => {
    expect(tagsOf(library)).toEqual({ a: [], b: [], c: [] })
  })

  it('tags the fragments named, and keeps two changes in quick succession', () => {
    const facts = [...library, changed('t1', ['a', 'b'], ['drums']), changed('t2', ['b'], ['dark'])]
    expect(tagsOf(facts)).toEqual({ a: ['drums'], b: ['drums', 'dark'], c: [] })
    expect(tagsInLibrary(foldFacts(facts).library)).toEqual(['dark', 'drums'])
  })

  it('takes a tag off', () => {
    expect(tagsOf([...library, changed('t1', ['a'], ['drums', 'dark']), changed('t2', ['a'], [], ['drums'])])['a']).toEqual(['dark'])
  })

  it('is a step: Undo takes it back, Redo puts it on again', () => {
    const facts = [...library, changed('t1', ['a'], ['drums']), { type: 'step_undone', at: 't2' } as const]
    expect(tagsOf(facts)['a']).toEqual([])
    expect(tagsOf([...facts, { type: 'step_redone', at: 't3' }])['a']).toEqual(['drums'])
  })

  it('refuses the change when a fragment named is not in the library', () => {
    const project = foldFacts([...library, changed('t1', ['a', 'ghost'], ['drums'])])
    expect(project.rejected.map(({ reason }) => reason)).toEqual([{ type: 'unknown_fragment', fragmentId: 'ghost' }])
    expect(project.library.find(({ id }) => id === 'a')?.tags).toEqual([])
  })

  it('brings in an imported fragment with the tags of its fact', () => {
    const imported: Fact = { type: 'fragment_imported', at: 't1', fragment: entry('d'), fileName: 'd.wav', tags: ['pack/vol1'] }
    expect(tagsOf([imported])['d']).toEqual(['pack/vol1'])
  })

  it('brings in a demo loop with the tags the pack gives it', () => {
    const demo: Fact = { type: 'demo_loop_added', at: 't1', fragment: entry('d'), tags: ['mood/warm'] }
    expect(tagsOf([demo])['d']).toEqual(['mood/warm'])
  })
})

describe('tag_styled', () => {
  it('picks a colour for a tag, which Undo takes back', () => {
    const styled: Fact = { type: 'tag_styled', at: 't1', tag: 'drums', color: 5 }
    expect(foldFacts([...library, styled]).tagColors).toEqual({ drums: 5 })
    expect(foldFacts([...library, styled, { type: 'step_undone', at: 't2' }]).tagColors).toEqual({})
  })
})

describe('tagRenaming', () => {
  const tagged = foldFacts([...library, changed('t1', ['a', 'b'], ['drums']), changed('t1', ['c'], ['bass'])])

  it('changes the tag on every fragment that has it, in one step', () => {
    const renaming = tagRenaming({ library: tagged.library, colors: {}, collections: [], from: 'drums', to: 'beats', at: 't5' })
    const facts = [...library, changed('t1', ['a', 'b'], ['drums']), changed('t1', ['c'], ['bass']), ...renaming]
    expect(tagsOf(facts)).toEqual({ a: ['beats'], b: ['beats'], c: ['bass'] })
    expect(tagsOf([...facts, { type: 'step_undone', at: 't6' }])).toEqual({ a: ['drums'], b: ['drums'], c: ['bass'] })
  })

  it('takes the colour picked for the old name along, unless the new name has its own', () => {
    expect(tagRenaming({ library: tagged.library, colors: { drums: 2 }, collections: [], from: 'drums', to: 'beats', at: 't5' })).toContainEqual({
      type: 'tag_styled',
      at: 't5',
      tag: 'beats',
      color: 2,
    })
    const both = tagRenaming({ library: tagged.library, colors: { drums: 2, bass: 6 }, collections: [], from: 'drums', to: 'bass', at: 't5' })
    expect(both.map(({ type }) => type)).toEqual(['fragment_tags_changed'])
  })

  it('merges into a tag that exists', () => {
    const renaming = tagRenaming({ library: tagged.library, colors: {}, collections: [], from: 'bass', to: 'drums', at: 't5' })
    expect(tagsOf([...library, changed('t1', ['a', 'b'], ['drums']), changed('t1', ['c'], ['bass']), ...renaming])['c']).toEqual(['drums'])
  })

  it('records nothing for the same name, or a tag nobody has', () => {
    expect(tagRenaming({ library: tagged.library, colors: {}, collections: [], from: 'drums', to: 'drums', at: 't5' })).toEqual([])
    expect(tagRenaming({ library: tagged.library, colors: {}, collections: [], from: 'ghost', to: 'x', at: 't5' })).toEqual([])
  })

  it('asks for the new name in the collections that asked for the old one, in the same step', () => {
    const saved: Fact = { type: 'filter_saved', at: 't2', name: 'Beats', filter: { tags: { all: ['drums'], any: [], none: ['bass'] } } }
    const other: Fact = { type: 'filter_saved', at: 't3', name: 'Low', filter: { tags: { all: ['bass'], any: [], none: [] } } }
    const before = [...library, changed('t1', ['a', 'b'], ['drums']), saved, other]
    const project = foldFacts(before)
    const renaming = tagRenaming({ ...project, colors: {}, from: 'drums', to: 'beats', at: 't5' })
    expect(renaming.filter(({ type }) => type === 'filter_saved')).toEqual([
      { type: 'filter_saved', at: 't5', name: 'Beats', filter: { tags: { all: ['beats'], any: [], none: ['bass'] } } },
    ])
    const renamed = foldFacts([...before, ...renaming])
    expect(renamed.collections.map(({ filter }) => filter.tags?.all)).toEqual([['beats'], ['bass']])
    expect(foldFacts([...before, ...renaming, { type: 'step_undone', at: 't6' }]).collections).toEqual(project.collections)
  })
})
