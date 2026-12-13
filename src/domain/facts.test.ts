import { describe, expect, it } from 'vitest'
import { audioIdsIn, foldFacts, type Fact, type FragmentEntry } from './facts.ts'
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
