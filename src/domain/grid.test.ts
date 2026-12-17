import { describe, expect, it } from 'vitest'
import {
  applyGridEdit,
  breadcrumbsOf,
  cellAt,
  cellsPlaying,
  copyNameOf,
  emptyGrid,
  enclosingSectionAt,
  gridAt,
  inherited,
  inheritedParams,
  newSectionParams,
  newTrackName,
  own,
  playedSectionsOf,
  repeatOf,
  sectionSeconds,
  songSurroundings,
  surroundingsAt,
  withoutFragment,
  type Grid,
  type GridEdit,
  type SectionParams,
} from './grid.ts'
import { declaredKey, unknownKey } from './key.ts'
import type { LoopTweak } from './tweak.ts'

const verse: SectionParams = { name: 'Verse', bars: 8, tempo: own({ bpm: 90 }), key: own(unknownKey) }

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

describe('set_cell_tweak', () => {
  const at = { path: [], sectionId: 'verse', trackId: 'bass' } as const
  const withLoop = build([{ type: 'set_cell', ...at, content: { type: 'loop', fragmentId: 'f1' } }], twoByOne)
  const tweak: LoopTweak = { semitones: -12, pitch: 'keep', time: 'double', gainDb: 6 }
  const tweakIt = (grid: Grid, edit: Partial<LoopTweak> = {}) =>
    applyGridEdit({ grid, edit: { type: 'set_cell_tweak', ...at, tweak: { ...tweak, ...edit } } })

  it('sets how a cell plays its loop, and keeps the loop', () => {
    const grid = build([{ type: 'set_cell_tweak', ...at, tweak }], withLoop)
    expect(grid.sections[0]?.cells['bass']).toEqual({ type: 'loop', fragmentId: 'f1', tweak })
  })

  it('leaves no tweak at all when nothing is changed', () => {
    const grid = build(
      [
        { type: 'set_cell_tweak', ...at, tweak },
        { type: 'set_cell_tweak', ...at, tweak: { semitones: 0, pitch: 'follow', time: 'normal', gainDb: 0 } },
      ],
      withLoop,
    )
    expect(grid).toEqual(withLoop)
  })

  it('loses the tweak when another loop is set in the cell', () => {
    const grid = build(
      [
        { type: 'set_cell_tweak', ...at, tweak },
        { type: 'set_cell', ...at, content: { type: 'loop', fragmentId: 'f2' } },
      ],
      withLoop,
    )
    expect(grid.sections[0]?.cells['bass']).toEqual({ type: 'loop', fragmentId: 'f2' })
  })

  it('refuses an empty cell, and a tweak out of its limits', () => {
    const problems = [tweakIt(twoByOne), tweakIt(withLoop, { semitones: 13 }), tweakIt(withLoop, { semitones: 1.5 }), tweakIt(withLoop, { gainDb: 13 })]
    expect(problems.map((result) => result.type === 'failed' && result.error.type)).toEqual([
      'cell_empty',
      'invalid_tweak',
      'invalid_tweak',
      'invalid_tweak',
    ])
  })
})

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
      [{ type: 'set_section_params', path: [], sectionId: 'verse', params: { ...verse, tempo: own({ bpm: 120 }) } }],
      twoByOne,
    )
    expect(faster.sections[0]?.tempo).toEqual(own({ bpm: 120 }))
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
  const chorus: SectionParams = { name: 'Chorus', bars: 4, tempo: own({ bpm: 120 }), key: own(declaredKey({ tonic: 0, mode: 'minor' })) }

  it('numbers new tracks', () => {
    expect(newTrackName(twoByOne)).toBe('Track 3')
  })

  it('starts a song with 8 bars, following its tempo and key', () => {
    expect(newSectionParams({ grid: emptyGrid, enclosing: undefined })).toEqual({ name: 'Section 1', bars: 8, ...inheritedParams })
  })

  it('continues with the bars of the last section, and follows the song', () => {
    expect(newSectionParams({ grid: twoByOne, enclosing: chorus })).toEqual({ name: 'Section 2', bars: 8, ...inheritedParams })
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
    expect(newSectionParams({ grid: emptyGrid, enclosing })).toEqual({ name: 'Section 1', bars: 4, ...inheritedParams })
    expect(enclosingSectionAt({ grid: song, path: [] })).toBeUndefined()
  })
})

describe('sectionSeconds', () => {
  it('gives the length of the section at its tempo', () => {
    expect(sectionSeconds({ bars: 4, tempo: { bpm: 120 } })).toBe(8)
  })
})

describe('sections that repeat, duplicate and move', () => {
  const chorus: SectionParams = { ...verse, name: 'Chorus' }
  const song = build(
    [
      { type: 'add_section', path: [], sectionId: 'chorus', params: chorus },
      { type: 'set_cell', path: [], sectionId: 'verse', trackId: 'drums', content: { type: 'loop', fragmentId: 'f1' } },
      { type: 'set_cell', path: [], sectionId: 'verse', trackId: 'bass', content: { type: 'section' } },
      { type: 'add_track', path: [{ sectionId: 'verse', trackId: 'bass' }], track: { id: 'in', name: 'In' } },
    ],
    twoByOne,
  )
  const names = (grid: Grid): readonly string[] => grid.sections.map(({ name }) => name)

  it('plays a section once until told how many times, and keeps one section to edit', () => {
    const [once] = song.sections
    expect(once && repeatOf(once)).toBe(1)
    const repeated = build([{ type: 'set_section_repeat', path: [], sectionId: 'verse', repeat: 3 }], song)
    expect(repeated.sections.map(repeatOf)).toEqual([3, 1])
    expect(repeated.sections).toHaveLength(2)
  })

  it('refuses a repeat that is not a whole number of times from 1 to 16', () => {
    const results = [0, 2.5, 17].map((repeat) =>
      applyGridEdit({ grid: song, edit: { type: 'set_section_repeat', path: [], sectionId: 'verse', repeat } }),
    )
    expect(results.map((result) => result.type === 'failed' && result.error.type)).toEqual(Array(3).fill('invalid_section_repeat'))
  })

  it('duplicates a section right after it, with its cells, its nested grids and its repeat', () => {
    const repeated = build([{ type: 'set_section_repeat', path: [], sectionId: 'verse', repeat: 2 }], song)
    const duplicate: GridEdit = { type: 'duplicate_section', path: [], sectionId: 'verse', copyId: 'verse-2', name: 'Verse copy' }
    const grid = build([duplicate], repeated)
    expect(names(grid)).toEqual(['Verse', 'Verse copy', 'Chorus'])
    const [original, copy] = grid.sections
    expect(copy).toEqual({ ...original, id: 'verse-2', name: 'Verse copy' })
    expect(gridAt({ grid, path: [{ sectionId: 'verse-2', trackId: 'bass' }] })?.tracks.map(({ id }) => id)).toEqual(['in'])
  })

  it('leaves the original as it is when the copy changes, down to its nested grid', () => {
    const duplicate: GridEdit = { type: 'duplicate_section', path: [], sectionId: 'verse', copyId: 'verse-2', name: 'Verse copy' }
    const grid = build(
      [
        duplicate,
        { type: 'set_cell', path: [], sectionId: 'verse-2', trackId: 'drums', content: { type: 'empty' } },
        { type: 'remove_track', path: [{ sectionId: 'verse-2', trackId: 'bass' }], trackId: 'in' },
      ],
      song,
    )
    expect(grid.sections[0]).toEqual(song.sections[0])
    expect(gridAt({ grid, path: [{ sectionId: 'verse-2', trackId: 'bass' }] })?.tracks).toEqual([])
  })

  it('refuses a copy under an id already there, or of a section that is not', () => {
    const taken = applyGridEdit({
      grid: song,
      edit: { type: 'duplicate_section', path: [], sectionId: 'verse', copyId: 'chorus', name: 'x' },
    })
    const ghost = applyGridEdit({
      grid: song,
      edit: { type: 'duplicate_section', path: [], sectionId: 'ghost', copyId: 'new', name: 'x' },
    })
    expect([taken, ghost].map((result) => result.type === 'failed' && result.error.type)).toEqual(['duplicate_id', 'section_not_found'])
  })

  it('names a copy so that no two sections are called the same', () => {
    expect(copyNameOf({ grid: song, name: 'Verse' })).toBe('Verse copy')
    const once = build([{ type: 'duplicate_section', path: [], sectionId: 'verse', copyId: 'v2', name: 'Verse copy' }], song)
    expect(copyNameOf({ grid: once, name: 'Verse' })).toBe('Verse copy 2')
  })

  it('moves a section to another place in the row', () => {
    expect(names(build([{ type: 'move_section', path: [], sectionId: 'chorus', index: 0 }], song))).toEqual(['Chorus', 'Verse'])
    const outside = applyGridEdit({ grid: song, edit: { type: 'move_section', path: [], sectionId: 'chorus', index: 2 } })
    expect(outside.type === 'failed' && outside.error.type).toBe('invalid_section_index')
  })
})

describe('moving and copying cells', () => {
  const song = build(
    [
      { type: 'add_section', path: [], sectionId: 'chorus', params: { ...verse, name: 'Chorus' } },
      { type: 'set_cell', path: [], sectionId: 'verse', trackId: 'drums', content: { type: 'loop', fragmentId: 'f1' } },
      { type: 'set_cell', path: [], sectionId: 'chorus', trackId: 'bass', content: { type: 'loop', fragmentId: 'f2' } },
    ],
    twoByOne,
  )
  const from = { sectionId: 'verse', trackId: 'drums' }
  const to = { sectionId: 'chorus', trackId: 'bass' }
  const cells = (grid: Grid) =>
    grid.sections.flatMap((section) => grid.tracks.map(({ id }) => cellAt({ section, trackId: id }).type))

  it('moves what a cell holds to another, in place of what was there, and leaves the first empty', () => {
    const grid = build([{ type: 'move_cell', path: [], from, to }], song)
    expect(cells(grid)).toEqual(['empty', 'empty', 'empty', 'loop'])
    expect(grid.sections[1] && cellAt({ section: grid.sections[1], trackId: 'bass' })).toEqual({ type: 'loop', fragmentId: 'f1' })
  })

  it('copies it, and the first cell keeps it', () => {
    const grid = build([{ type: 'copy_cell', path: [], from, to: { sectionId: 'chorus', trackId: 'drums' } }], song)
    expect(cells(grid)).toEqual(['loop', 'empty', 'loop', 'loop'])
  })

  it('takes the tweak of a cell along, moved or copied', () => {
    const tweak = { semitones: 2, pitch: 'follow', time: 'half', gainDb: -3 } as const
    const tweaked = build([{ type: 'set_cell_tweak', path: [], ...from, tweak }], song)
    const copy = build([{ type: 'copy_cell', path: [], from, to }], tweaked)
    const moved = build([{ type: 'move_cell', path: [], from, to }], tweaked)
    const loop = { type: 'loop', fragmentId: 'f1', tweak }
    expect(copy.sections[0] && cellAt({ section: copy.sections[0], trackId: 'drums' })).toEqual(loop)
    expect(copy.sections[1] && cellAt({ section: copy.sections[1], trackId: 'bass' })).toEqual(loop)
    expect(moved.sections[1] && cellAt({ section: moved.sections[1], trackId: 'bass' })).toEqual(loop)
  })

  it('leaves a cell moved onto itself as it is', () => {
    expect(build([{ type: 'move_cell', path: [], from, to: from }], song)).toEqual(song)
  })

  it('refuses a cell of a track or a section that is not there', () => {
    const ghostTrack = applyGridEdit({ grid: song, edit: { type: 'move_cell', path: [], from, to: { ...to, trackId: 'ghost' } } })
    const ghostSection = applyGridEdit({ grid: song, edit: { type: 'copy_cell', path: [], from: { ...from, sectionId: 'ghost' }, to } })
    expect([ghostTrack, ghostSection].map((result) => result.type === 'failed' && result.error.type)).toEqual([
      'track_not_found',
      'section_not_found',
    ])
  })
})

describe('cellsPlaying and withoutFragment', () => {
  const nested: Grid = {
    tracks: [{ id: 'n', name: 'N' }],
    sections: [{ ...verse, id: 'na', cells: { n: { type: 'loop', fragmentId: 'sub' } } }],
    params: inheritedParams,
  }
  const grid: Grid = {
    tracks: [
      { id: 'low', name: 'Low' },
      { id: 'keys', name: 'Keys' },
    ],
    sections: [
      { ...verse, id: 'a', cells: { low: { type: 'loop', fragmentId: 'sub' }, keys: { type: 'loop', fragmentId: 'pad' } } },
      { ...verse, id: 'b', cells: { low: { type: 'section', grid: nested } } },
    ],
    params: inheritedParams,
  }

  it('counts the cells that play a fragment, nested ones included', () => {
    expect(cellsPlaying({ grid, fragmentId: 'sub' })).toBe(2)
    expect(cellsPlaying({ grid, fragmentId: 'pad' })).toBe(1)
    expect(cellsPlaying({ grid, fragmentId: 'none' })).toBe(0)
  })

  it('empties them at every level, and leaves the rest', () => {
    const left = withoutFragment({ grid, fragmentId: 'sub' })
    expect(cellsPlaying({ grid: left, fragmentId: 'sub' })).toBe(0)
    expect(cellsPlaying({ grid: left, fragmentId: 'pad' })).toBe(1)
    expect(left.sections[1]?.cells['low']?.type).toBe('section')
    expect(withoutFragment({ grid, fragmentId: 'none' })).toBe(grid)
  })
})

describe('tempo and key, down the song', () => {
  const e = declaredKey({ tonic: 4, mode: 'minor' })
  const d = declaredKey({ tonic: 2, mode: 'major' })
  const following: SectionParams = { name: 'Follows', bars: 4, ...inheritedParams }
  const inD: SectionParams = { name: 'In D', bars: 4, tempo: inherited, key: own(d) }
  const song = build([
    { type: 'set_grid_params', path: [], params: { tempo: own({ bpm: 100 }), key: own(e) } },
    { type: 'add_track', path: [], track: { id: 'keys', name: 'Keys' } },
    { type: 'add_section', path: [], sectionId: 'a', params: following },
    { type: 'add_section', path: [], sectionId: 'b', params: inD },
    { type: 'set_cell', path: [], sectionId: 'b', trackId: 'keys', content: { type: 'section' } },
    { type: 'add_track', path: [{ sectionId: 'b', trackId: 'keys' }], track: { id: 'in', name: 'In' } },
    { type: 'add_section', path: [{ sectionId: 'b', trackId: 'keys' }], sectionId: 'inner', params: following },
  ])
  const nestedPath = [{ sectionId: 'b', trackId: 'keys' }]
  const played = (grid: Grid, within = songSurroundings) =>
    playedSectionsOf({ grid, within }).map(({ id, tempo, key }) => ({ id, tempo, key }))

  it('plays a section in the song’s tempo and key, unless it has its own', () => {
    expect(played(song)).toEqual([
      { id: 'a', tempo: { bpm: 100 }, key: e },
      { id: 'b', tempo: { bpm: 100 }, key: d },
    ])
  })

  it('plays a nested grid in the section that holds it, and its sections in turn', () => {
    expect(surroundingsAt({ grid: song, path: nestedPath })).toEqual({ tempo: { bpm: 100 }, key: d })
    expect(surroundingsAt({ grid: song, path: [] })).toEqual(songSurroundings)
    const nested = gridAt({ grid: song, path: nestedPath })
    expect(nested?.params).toEqual(inheritedParams)
    expect(nested && played(nested, surroundingsAt({ grid: song, path: nestedPath }))).toEqual([
      { id: 'inner', tempo: { bpm: 100 }, key: d },
    ])
  })

  it('keeps an own value when the song changes: a section in D stays in D', () => {
    const moved = build([{ type: 'set_grid_params', path: [], params: { key: own(declaredKey({ tonic: 7, mode: 'minor' })), tempo: own({ bpm: 80 }) } }], song)
    expect(played(moved)).toEqual([
      { id: 'a', tempo: { bpm: 80 }, key: declaredKey({ tonic: 7, mode: 'minor' }) },
      { id: 'b', tempo: { bpm: 80 }, key: d },
    ])
  })

  it('gives a nested grid its own tempo, and back to its section’s', () => {
    const own90 = build([{ type: 'set_grid_params', path: nestedPath, params: { tempo: own({ bpm: 90 }) } }], song)
    const nested = gridAt({ grid: own90, path: nestedPath })
    expect(nested && played(nested, surroundingsAt({ grid: own90, path: nestedPath }))).toEqual([
      { id: 'inner', tempo: { bpm: 90 }, key: d },
    ])
    const back = build([{ type: 'set_grid_params', path: nestedPath, params: { tempo: inherited } }], own90)
    expect(gridAt({ grid: back, path: nestedPath })?.params).toEqual(inheritedParams)
  })

  it('sets a section back to following the song', () => {
    const followed = build([{ type: 'set_section_params', path: [], sectionId: 'b', params: { key: inherited } }], song)
    expect(played(followed)[1]).toEqual({ id: 'b', tempo: { bpm: 100 }, key: e })
  })

  it('refuses an own tempo out of range, on the song or on a section', () => {
    const song500 = applyGridEdit({ grid: song, edit: { type: 'set_grid_params', path: [], params: { tempo: own({ bpm: 500 }) } } })
    const section500 = applyGridEdit({
      grid: song,
      edit: { type: 'set_section_params', path: [], sectionId: 'a', params: { tempo: own({ bpm: 500 }) } },
    })
    expect([song500, section500].map((result) => result.type === 'failed' && result.error.type)).toEqual([
      'invalid_section_params',
      'invalid_section_params',
    ])
  })

  it('gives a song begun before songs had a tempo and key those of its first section that has its own', () => {
    const old = build([
      { type: 'add_section', path: [], sectionId: 'a', params: { name: 'A', bars: 4, tempo: own({ bpm: 84 }), key: own(e) } },
      { type: 'add_section', path: [], sectionId: 'b', params: { name: 'B', bars: 4, tempo: own({ bpm: 90 }), key: own(d) } },
    ])
    expect(old.params).toEqual({ tempo: own({ bpm: 84 }), key: own(e) })
    // Its sections keep their own: nothing that played changes.
    expect(played(old).map(({ tempo }) => tempo.bpm)).toEqual([84, 90])
  })

  it('leaves a song that has its own tempo and key as it is when sections come', () => {
    expect(song.params).toEqual({ tempo: own({ bpm: 100 }), key: own(e) })
  })
})

describe('set_cell_tweak, twice in quick succession', () => {
  it('keeps both changes: each carries only what it changes', () => {
    const at = { path: [], sectionId: 'verse', trackId: 'bass' } as const
    const grid = build(
      [
        { type: 'set_cell', ...at, content: { type: 'loop', fragmentId: 'f1' } },
        { type: 'set_cell_tweak', ...at, tweak: { gainDb: 3 } },
        { type: 'set_cell_tweak', ...at, tweak: { time: 'half' } },
      ],
      twoByOne,
    )
    expect(grid.sections[0]?.cells['bass']).toEqual({
      type: 'loop',
      fragmentId: 'f1',
      tweak: { semitones: 0, pitch: 'follow', time: 'half', gainDb: 3 },
    })
  })
})
