import { describe, expect, it } from 'vitest'
import { audioIdsIn, canRedo, canUndo, foldFacts, type Fact, type FragmentEntry } from './facts.ts'
import { unknownMetadata } from './fragment.ts'
import { cellAt } from './grid.ts'
import { unknownKey } from './key.ts'

const at = '2026-12-13T10:00:00Z'

const entry = (id: string): FragmentEntry => ({
  id,
  name: id,
  audio: { id: `audio-${id}`, format: 'mp3', audibleSeconds: 10.67 },
  metadata: unknownMetadata,
})

const history: readonly Fact[] = [
  { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'Drill 90BPM 4Bars Sub Loop Am.wav' },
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
    type: 'fragment_metadata_corrected',
    at,
    fragmentId: 'hats',
    metadata: { ...unknownMetadata, bpm: { type: 'declared', bpm: 70, source: 'manual' } },
  },
  { type: 'grid_edited', at, edit: { type: 'add_track', path: [], track: { id: 'low', name: 'Low end' } } },
  {
    type: 'grid_edited',
    at,
    edit: { type: 'add_section', path: [], sectionId: 'a', params: { name: 'A', bars: 4, tempo: { bpm: 90 }, key: unknownKey } },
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

  it('applies metadata corrections', () => {
    expect(project.library.find(({ id }) => id === 'hats')?.metadata.bpm).toEqual({
      type: 'declared',
      bpm: 70,
      source: 'manual',
    })
  })

  it('builds the song from the grid edits', () => {
    const [section] = project.song.sections
    expect(section && cellAt({ section, trackId: 'low' })).toEqual({ type: 'loop', fragmentId: 'sub' })
    expect(project.rejected).toEqual([])
  })

  it('keeps going past facts it cannot apply, and says why', () => {
    const broken: readonly Fact[] = [
      ...history,
      { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'again.wav' },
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
      { type: 'fragment_imported', at: 't0', fragment: entry('one'), fileName: 'one.wav' },
      added('a', 't1'),
      { type: 'fragment_imported', at: 't2', fragment: entry('two'), fileName: 'two.wav' },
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
