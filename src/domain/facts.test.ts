import { describe, expect, it } from 'vitest'
import { audioIdsIn, canRedo, canUndo, foldFacts, type Fact, type FragmentEntry } from './facts.ts'
import { unknownMetadata } from './fragment.ts'
import { cellAt, own } from './grid.ts'
import { unknownKey } from './key.ts'

const at = '2026-12-13T10:00:00Z'

const entry = (id: string): FragmentEntry => ({
  id,
  name: id,
  audio: { id: `audio-${id}`, format: 'mp3', audibleSeconds: 10.67 },
  metadata: unknownMetadata,
})

const history: readonly Fact[] = [
  { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'Drill 90BPM 4Bars Sub Loop Am.wav', tags: [] },
  { type: 'loop_generated', at, fragment: entry('hats'), brief: 'trap hats, 140 BPM' },
  { type: 'section_generated', at, fragment: entry('song'), prompt: 'Warm lo-fi hip hop, 90 BPM, A minor' },
  {
    type: 'stems_separated',
    at,
    parentId: 'song',
    stems: [
      { ...entry('song-vocals'), stemName: 'vocals' },
      { ...entry('song-instrumental'), stemName: 'instrumental' },
    ],
  },
  {
    type: 'fragment_described',
    at,
    fragmentId: 'hats',
    patch: { bpm: { type: 'declared', value: 70, by: 'user' } },
  },
  { type: 'grid_edited', at, edit: { type: 'add_track', path: [], track: { id: 'low', name: 'Low end' } } },
  {
    type: 'grid_edited',
    at,
    edit: { type: 'add_section', path: [], sectionId: 'a', params: { name: 'A', bars: 4, tempo: own({ bpm: 90 }), key: own(unknownKey) } },
  },
  {
    type: 'grid_edited',
    at,
    edit: { type: 'set_cell', path: [], sectionId: 'a', trackId: 'low', content: { type: 'loop', fragmentId: 'sub' } },
  },
]

describe('foldFacts', () => {
  const project = foldFacts(history)

  it('builds the library with each origin, in order', () => {
    expect(project.library.map(({ id, origin }) => [id, origin.type])).toEqual([
      ['sub', 'imported'],
      ['hats', 'generated_loop'],
      ['song', 'generated_section'],
      ['song-vocals', 'stem_of'],
      ['song-instrumental', 'stem_of'],
    ])
    expect(project.library[3]?.origin).toEqual({ type: 'stem_of', parentId: 'song', stemName: 'vocals' })
  })

  it('applies descriptions, changing only the fields they carry', () => {
    expect(project.library.find(({ id }) => id === 'hats')?.metadata).toEqual({
      ...unknownMetadata,
      bpm: { type: 'declared', value: 70, by: 'user' },
    })
  })

  it('keeps both of two descriptions made in quick succession', () => {
    const genre = { type: 'declared', value: 'house', by: 'user' } as const
    const instrument = { type: 'declared', value: 'drums', by: 'user' } as const
    const described = foldFacts([
      ...history,
      { type: 'fragment_described', at: 't8', fragmentId: 'hats', patch: { genre } },
      { type: 'fragment_described', at: 't9', fragmentId: 'hats', patch: { instrument } },
    ])
    expect(described.library.find(({ id }) => id === 'hats')?.metadata).toMatchObject({ genre, instrument })
  })

  it('builds the song from the grid edits', () => {
    const [section] = project.song.sections
    expect(section && cellAt({ section, trackId: 'low' })).toEqual({ type: 'loop', fragmentId: 'sub' })
    expect(project.rejected).toEqual([])
  })

  it('keeps going past facts it cannot apply, and says why', () => {
    const broken: readonly Fact[] = [
      ...history,
      { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'again.wav', tags: [] },
      { type: 'stems_separated', at, parentId: 'ghost', stems: [] },
      {
        type: 'grid_edited',
        at,
        edit: { type: 'set_cell', path: [], sectionId: 'a', trackId: 'low', content: { type: 'loop', fragmentId: 'ghost' } },
      },
      { type: 'grid_edited', at, edit: { type: 'remove_track', path: [], trackId: 'nope' } },
    ]
    const { library, rejected } = foldFacts(broken)
    expect(library).toHaveLength(5)
    expect(rejected.map(({ reason }) => reason)).toEqual([
      { type: 'duplicate_fragment', fragmentId: 'sub' },
      { type: 'unknown_fragment', fragmentId: 'ghost' },
      { type: 'unknown_fragment', fragmentId: 'ghost' },
      { type: 'grid_edit_failed', problem: { type: 'track_not_found', trackId: 'nope' } },
    ])
  })
})

describe('audioIdsIn', () => {
  it('lists every audio the facts refer to, once', () => {
    expect(audioIdsIn([...history, ...history.slice(0, 1)])).toEqual([
      'audio-sub',
      'audio-hats',
      'audio-song',
      'audio-song-vocals',
      'audio-song-instrumental',
    ])
  })
})

describe('undo and redo', () => {
  const undone = (when: string): Fact => ({ type: 'step_undone', at: when })
  const redone = (when: string): Fact => ({ type: 'step_redone', at: when })
  const added = (id: string, when: string): Fact => ({
    type: 'grid_edited',
    at: when,
    edit: { type: 'add_track', path: [], track: { id, name: id } },
  })
  const trackIds = (facts: readonly Fact[]): readonly string[] => foldFacts(facts).song.tracks.map(({ id }) => id)

  it('takes the last step back, then takes it again', () => {
    const steps = [added('a', 't1'), added('b', 't2')]
    expect(trackIds([...steps, undone('t3')])).toEqual(['a'])
    expect(trackIds([...steps, undone('t3'), undone('t4')])).toEqual([])
    expect(trackIds([...steps, undone('t3'), undone('t4'), redone('t5')])).toEqual(['a'])
    expect(trackIds([...steps, undone('t3'), redone('t4')])).toEqual(['a', 'b'])
  })

  it('takes back together the edits recorded at the same moment: a composed song is one step', () => {
    const composed = [added('a', 't1'), added('b', 't2'), added('c', 't2'), added('d', 't2')]
    expect(trackIds([...composed, undone('t3')])).toEqual(['a'])
    expect(trackIds([...composed, undone('t3'), redone('t4')])).toEqual(['a', 'b', 'c', 'd'])
  })

  it('starts a new step after an undo, even at the moment of the step undone', () => {
    expect(trackIds([added('a', 't1'), undone('t2'), added('b', 't1'), added('c', 't3'), undone('t4')])).toEqual(['b'])
  })

  it('forgets what could be redone once a new step is made', () => {
    const facts = [added('a', 't1'), undone('t2'), added('b', 't3')]
    expect(canRedo(foldFacts(facts))).toBe(false)
    expect(foldFacts([...facts, redone('t4')]).rejected.map(({ reason }) => reason)).toEqual([{ type: 'nothing_to_redo' }])
    expect(trackIds([...facts, redone('t4')])).toEqual(['b'])
  })

  it('rejects an undo with nothing to take back, and leaves the project as it is', () => {
    const project = foldFacts([undone('t1')])
    expect(project.rejected.map(({ reason }) => reason)).toEqual([{ type: 'nothing_to_undo' }])
    expect(canUndo(project)).toBe(false)
  })

  it('takes back a correction in the library', () => {
    const corrected = foldFacts([...history, undone('later')])
    // The whole history was recorded at one moment: one step, back to before its first change.
    expect(corrected.library.find(({ id }) => id === 'hats')?.metadata).toEqual(unknownMetadata)
    expect(corrected.song.tracks).toEqual([])
  })

  it('never takes a fragment out of the library: what came in after the step stays', () => {
    const facts: readonly Fact[] = [
      { type: 'fragment_imported', at: 't0', fragment: entry('one'), fileName: 'one.wav', tags: [] },
      added('a', 't1'),
      { type: 'fragment_imported', at: 't2', fragment: entry('two'), fileName: 'two.wav', tags: [] },
      undone('t3'),
    ]
    const project = foldFacts(facts)
    expect(project.song.tracks).toEqual([])
    expect(project.library.map(({ id }) => id)).toEqual(['one', 'two'])
    expect(canUndo(project)).toBe(false)
  })

  it('does not count an edit that was refused as a step', () => {
    const refused: Fact = { type: 'grid_edited', at: 't2', edit: { type: 'remove_track', path: [], trackId: 'ghost' } }
    expect(trackIds([added('a', 't1'), refused, undone('t3')])).toEqual([])
  })
})

describe('renaming and removing fragments', () => {
  const later = (type: 'step_undone' | 'step_redone', when: string): Fact => ({ type, at: when })
  const songUsingSub = history.slice(0, 8)
  const removed: Fact = { type: 'fragment_removed', at: 't9', fragmentId: 'sub' }
  const subCell = (facts: readonly Fact[]) => {
    const [section] = foldFacts(facts).song.sections
    return section === undefined ? undefined : cellAt({ section, trackId: 'low' })
  }
  const libraryIds = (facts: readonly Fact[]) => foldFacts(facts).library.map(({ id }) => id)

  it('renames a fragment, and takes the name back with Undo', () => {
    const renamed: Fact = { type: 'fragment_renamed', at: 't9', fragmentId: 'hats', name: 'Trap hats' }
    expect(foldFacts([...history, renamed]).library.find(({ id }) => id === 'hats')?.name).toBe('Trap hats')
    expect(foldFacts([...history, renamed, later('step_undone', 't10')]).library.find(({ id }) => id === 'hats')?.name).toBe('hats')
  })

  it('removes a fragment and empties the cells that played it, as one step', () => {
    expect(subCell(songUsingSub)).toEqual({ type: 'loop', fragmentId: 'sub' })
    expect(libraryIds([...songUsingSub, removed])).not.toContain('sub')
    expect(subCell([...songUsingSub, removed])).toEqual({ type: 'empty' })
  })

  it('puts the fragment and its cells back with Undo, and takes them away again with Redo', () => {
    const undone = [...songUsingSub, removed, later('step_undone', 't10')]
    expect(libraryIds(undone)).toEqual(['sub', 'hats', 'song', 'song-vocals', 'song-instrumental'])
    expect(subCell(undone)).toEqual({ type: 'loop', fragmentId: 'sub' })
    const redone = [...undone, later('step_redone', 't11')]
    expect(libraryIds(redone)).not.toContain('sub')
    expect(subCell(redone)).toEqual({ type: 'empty' })
  })

  it('keeps a fragment imported after the removal through Undo and Redo', () => {
    const imported: Fact = { type: 'fragment_imported', at: 't10', fragment: entry('new'), fileName: 'new.wav', tags: [] }
    const facts = [...songUsingSub, removed, imported, later('step_undone', 't11'), later('step_redone', 't12')]
    expect(libraryIds(facts)).toEqual(['hats', 'song', 'song-vocals', 'song-instrumental', 'new'])
  })

  it('refuses to remove or rename a fragment that is not there', () => {
    const { rejected } = foldFacts([removed, { type: 'fragment_renamed', at, fragmentId: 'ghost', name: 'x' }])
    expect(rejected.map(({ reason }) => reason)).toEqual([
      { type: 'unknown_fragment', fragmentId: 'sub' },
      { type: 'unknown_fragment', fragmentId: 'ghost' },
    ])
  })
})

describe('song_composed', () => {
  it('remembers the seed and the grid composed, which a reload folds back', () => {
    const composed: Fact = { type: 'song_composed', at, path: [], seed: 42 }
    const project = foldFacts([...history, composed])
    expect(project.composed?.seed).toBe(42)
    expect(project.composed?.grid).toBe(project.song)
  })

  it('rejects a composition recorded for a grid that is not in the song', () => {
    const lost: Fact = { type: 'song_composed', at, path: [{ sectionId: 'a', trackId: 'low' }], seed: 3 }
    expect(foldFacts([...history, lost]).rejected.map(({ reason }) => reason)).toEqual([{ type: 'composed_grid_missing' }])
  })
})

describe('section params, changed in quick succession', () => {
  it('keeps both changes when each edit carries only its own', () => {
    const bars: Fact = { type: 'grid_edited', at: 't1', edit: { type: 'set_section_params', path: [], sectionId: 'a', params: { bars: 8 } } }
    const tempo: Fact = {
      type: 'grid_edited',
      at: 't2',
      edit: { type: 'set_section_params', path: [], sectionId: 'a', params: { tempo: own({ bpm: 100 }) } },
    }
    const [section] = foldFacts([...history, bars, tempo]).song.sections
    expect(section).toMatchObject({ bars: 8, tempo: own({ bpm: 100 }) })
  })
})

describe('collections', () => {
  const dark: Fact = { type: 'filter_saved', at: 't1', name: 'Dark', filter: { tags: { all: ['dark'], any: [], none: [] } } }
  const slow: Fact = { type: 'filter_saved', at: 't2', name: 'Slow', filter: { bpmRange: { min: 60, max: 90 } } }
  const names = (facts: readonly Fact[]) => foldFacts(facts).collections.map(({ name }) => name)

  it('has none in facts written before them', () => {
    expect(foldFacts(history).collections).toEqual([])
  })

  it('keeps filters saved under a name, in order, one saved again under its name in its place', () => {
    const again: Fact = { type: 'filter_saved', at: 't3', name: 'Dark', filter: { genre: 'lo-fi' } }
    expect(names([dark, slow])).toEqual(['Dark', 'Slow'])
    expect(foldFacts([dark, slow, again]).collections).toEqual([
      { name: 'Dark', filter: { genre: 'lo-fi' } },
      { name: 'Slow', filter: { bpmRange: { min: 60, max: 90 } } },
    ])
  })

  it('removes a collection, and puts it back with Undo', () => {
    const removed: Fact = { type: 'filter_removed', at: 't3', name: 'Dark' }
    expect(names([dark, slow, removed])).toEqual(['Slow'])
    expect(names([dark, slow, removed, { type: 'step_undone', at: 't4' }])).toEqual(['Dark', 'Slow'])
    expect(names([dark, slow, { type: 'step_undone', at: 't4' }])).toEqual(['Dark'])
  })

  it('refuses to remove a collection that is not there', () => {
    const { rejected } = foldFacts([{ type: 'filter_removed', at, name: 'Ghost' }])
    expect(rejected.map(({ reason }) => reason)).toEqual([{ type: 'unknown_collection', name: 'Ghost' }])
  })
})

describe('a clip tweaked', () => {
  const tweak = { gainDb: -6, formants: true }
  const tweaked: Fact = { type: 'clip_tweaked', at: 't2', fragmentId: 'sub', tweak }

  it('plays its fragment its way in every cell, and is undone as a step', () => {
    const project = foldFacts([...history, tweaked])
    expect(project.library[0]?.tweak).toEqual(tweak)
    expect(canUndo(project)).toBe(true)
    expect(foldFacts([...history, tweaked, { type: 'step_undone', at: 't3' }]).library[0]).not.toHaveProperty('tweak')
  })

  it('leaves no tweak at all when nothing is changed', () => {
    const project = foldFacts([...history, tweaked, { ...tweaked, at: 't3', tweak: { gainDb: 0, formants: false } }])
    expect(project.library[0]).toEqual(foldFacts(history).library[0])
  })

  it('keeps both of two changes in quick succession: each carries only what it changes', () => {
    const project = foldFacts([...history, { ...tweaked, tweak: { gainDb: 3 } }, { ...tweaked, at: 't3', tweak: { formants: true } }])
    expect(project.library[0]?.tweak).toEqual({ gainDb: 3, formants: true })
  })

  it('is rejected for a fragment not in the library', () => {
    expect(foldFacts([...history, { ...tweaked, fragmentId: 'ghost' }]).rejected).toHaveLength(1)
  })
})
