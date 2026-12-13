import { describe, expect, it } from 'vitest'
import {
  applyGridEdit,
  breadcrumbsOf,
  cellAt,
  emptyGrid,
  enclosingSectionAt,
  gridAt,
  newSectionParams,
  newTrackName,
  sectionSeconds,
  type Grid,
  type GridEdit,
  type SectionParams,
} from './grid.ts'
import { declaredKey, unknownKey } from './key.ts'

const verse: SectionParams = { name: 'Verse', bars: 8, tempo: { bpm: 90 }, key: unknownKey }

// Applies edits in turn; a failed one fails the test.
const build = (edits: readonly GridEdit[], grid: Grid = emptyGrid): Grid =>
  edits.reduce((current, edit) => {
    const result = applyGridEdit({ grid: current, edit })
    if (result.type === 'failed') throw new Error(`${edit.type}: ${JSON.stringify(result.error)}`)
    return result.value
  }, grid)

const twoByOne = build([
  { type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } },
  { type: 'add_track', path: [], track: { id: 'bass', name: 'Bass' } },
  { type: 'add_section', path: [], sectionId: 'verse', params: verse },
])

describe('applyGridEdit', () => {
  it('adds tracks and sections, with empty cells', () => {
    expect(twoByOne.tracks.map(({ name }) => name)).toEqual(['Drums', 'Bass'])
    const [section] = twoByOne.sections
    expect(section && cellAt({ section, trackId: 'bass' })).toEqual({ type: 'empty' })
  })

  it('sets a loop in a cell', () => {
    const grid = build(
      [{ type: 'set_cell', path: [], sectionId: 'verse', trackId: 'bass', content: { type: 'loop', fragmentId: 'f1' } }],
      twoByOne,
    )
    expect(grid.sections[0]?.cells['bass']).toEqual({ type: 'loop', fragmentId: 'f1' })
  })

  it('renames a track', () => {
    const grid = build([{ type: 'rename_track', path: [], trackId: 'bass', name: 'Sub' }], twoByOne)
    expect(grid.tracks.map(({ name }) => name)).toEqual(['Drums', 'Sub'])
    expect(applyGridEdit({ grid, edit: { type: 'rename_track', path: [], trackId: 'keys', name: 'Keys' } })).toMatchObject({
      error: { type: 'track_not_found' },
    })
  })

  it('removes a track together with its cells', () => {
    const grid = build(
      [
        { type: 'set_cell', path: [], sectionId: 'verse', trackId: 'bass', content: { type: 'loop', fragmentId: 'f1' } },
        { type: 'remove_track', path: [], trackId: 'bass' },
      ],
      twoByOne,
    )
    expect(grid.tracks.map(({ id }) => id)).toEqual(['drums'])
    expect(grid.sections[0]?.cells).toEqual({})
  })

  it('sets the volume of a track, within its limits', () => {
    const quieter = applyGridEdit({ grid: twoByOne, edit: { type: 'set_track_volume', path: [], trackId: 'bass', volume: -6 } })
    expect(quieter).toMatchObject({ type: 'ok', value: { tracks: [{ id: 'drums' }, { id: 'bass', volume: -6 }] } })
    const tooLoud = applyGridEdit({ grid: twoByOne, edit: { type: 'set_track_volume', path: [], trackId: 'bass', volume: 3 } })
    expect(tooLoud).toMatchObject({ type: 'failed', error: { type: 'invalid_track_volume' } })
    const added = applyGridEdit({ grid: twoByOne, edit: { type: 'add_track', path: [], track: { id: 'x', name: 'X', volume: -99 } } })
    expect(added).toMatchObject({ type: 'failed', error: { type: 'invalid_track_volume' } })
  })

  it('changes the parameters of a section and removes it', () => {
    const faster = build(
      [{ type: 'set_section_params', path: [], sectionId: 'verse', params: { ...verse, tempo: { bpm: 120 } } }],
      twoByOne,
    )
    expect(faster.sections[0]?.tempo).toEqual({ bpm: 120 })
    expect(build([{ type: 'remove_section', path: [], sectionId: 'verse' }], faster).sections).toEqual([])
  })

  it('names what is wrong with an edit', () => {
    const apply = (edit: GridEdit) => applyGridEdit({ grid: twoByOne, edit })
    expect(apply({ type: 'add_track', path: [], track: { id: 'bass', name: 'Again' } })).toEqual({
      type: 'failed',
      error: { type: 'duplicate_id', id: 'bass' },
    })
    expect(apply({ type: 'remove_section', path: [], sectionId: 'chorus' })).toMatchObject({
      error: { type: 'section_not_found' },
    })
    expect(
      apply({ type: 'set_cell', path: [], sectionId: 'verse', trackId: 'keys', content: { type: 'empty' } }),
    ).toMatchObject({ error: { type: 'track_not_found' } })
    expect(apply({ type: 'add_section', path: [], sectionId: 'odd', params: { ...verse, bars: 2.5 } })).toMatchObject({
      error: { type: 'invalid_section_params' },
    })
  })
})

describe('nested sections', () => {
  const into = [{ sectionId: 'verse', trackId: 'drums' }] as const
  const nested = build(
    [
      { type: 'set_cell', path: [], sectionId: 'verse', trackId: 'drums', content: { type: 'section' } },
      { type: 'add_track', path: into, track: { id: 'kick', name: 'Kick' } },
      { type: 'add_section', path: into, sectionId: 'fill', params: { ...verse, name: 'Fill', bars: 1 } },
      { type: 'set_cell', path: into, sectionId: 'fill', trackId: 'kick', content: { type: 'loop', fragmentId: 'k1' } },
    ],
    twoByOne,
  )

  it('edits the grid at the end of the path and keeps the rest', () => {
    const inner = gridAt({ grid: nested, path: into })
    expect(inner?.tracks.map(({ name }) => name)).toEqual(['Kick'])
    expect(inner?.sections[0]?.cells['kick']).toEqual({ type: 'loop', fragmentId: 'k1' })
    expect(nested.tracks).toEqual(twoByOne.tracks)
  })

  it('refuses a path that leads nowhere', () => {
    const edit: GridEdit = { type: 'add_track', path: [{ sectionId: 'verse', trackId: 'bass' }], track: { id: 't', name: 'T' } }
    expect(applyGridEdit({ grid: nested, edit })).toEqual({ type: 'failed', error: { type: 'path_not_found' } })
    expect(gridAt({ grid: nested, path: [{ sectionId: 'verse', trackId: 'bass' }] })).toBeUndefined()
  })

  it('gives one breadcrumb per level', () => {
    expect(breadcrumbsOf({ grid: nested, path: into })).toEqual([
      { label: 'Song', path: [] },
      { label: 'Verse / Drums', path: into },
    ])
  })
})

describe('what new tracks and sections start as', () => {
  const chorus: SectionParams = { name: 'Chorus', bars: 4, tempo: { bpm: 120 }, key: declaredKey({ tonic: 0, mode: 'minor' }) }

  it('numbers new tracks', () => {
    expect(newTrackName(twoByOne)).toBe('Track 3')
  })

  it('starts a song with 8 bars at 120 BPM, in no key', () => {
    expect(newSectionParams({ grid: emptyGrid, enclosing: undefined })).toEqual({
      name: 'Section 1',
      bars: 8,
      tempo: { bpm: 120 },
      key: unknownKey,
    })
  })

  it('continues with the bars, tempo and key of the last section', () => {
    expect(newSectionParams({ grid: twoByOne, enclosing: chorus })).toEqual({ ...verse, name: 'Section 2' })
  })

  it('starts a nested grid like the section it sits in', () => {
    const song = build(
      [
        { type: 'add_section', path: [], sectionId: 'chorus', params: chorus },
        { type: 'set_cell', path: [], sectionId: 'chorus', trackId: 'drums', content: { type: 'section' } },
      ],
      twoByOne,
    )
    const path = [{ sectionId: 'chorus', trackId: 'drums' }]
    const enclosing = enclosingSectionAt({ grid: song, path })
    expect(enclosing?.name).toBe('Chorus')
    expect(newSectionParams({ grid: emptyGrid, enclosing })).toEqual({ ...chorus, name: 'Section 1' })
    expect(enclosingSectionAt({ grid: song, path: [] })).toBeUndefined()
  })
})

describe('sectionSeconds', () => {
  it('gives the length of the section at its tempo', () => {
    expect(sectionSeconds({ ...verse, bars: 4, tempo: { bpm: 120 } })).toBe(8)
  })
})
