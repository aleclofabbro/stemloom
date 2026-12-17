import { describe, expect, it } from 'vitest'
import { composeSong, defaultComplexity } from './compose.ts'
import { unknownMetadata, type Fragment } from './fragment.ts'
import { applyGridEdit, emptyGrid, gridAt, inheritedParams, own, type Grid, type GridEdit } from './grid.ts'
import { unknownKey } from './key.ts'
import { editsToReplace } from './replaceGrid.ts'

const applyAll = ({ grid, edits }: { readonly grid: Grid; readonly edits: readonly GridEdit[] }): Grid =>
  edits.reduce((current, edit) => {
    const result = applyGridEdit({ grid: current, edit })
    if (result.type === 'failed') throw new Error(`${edit.type}: ${result.error.type}`)
    return result.value
  }, grid)

const library: readonly Fragment[] = ['a', 'b', 'c'].map((id) => ({
  id,
  name: id,
  origin: { type: 'imported', fileName: `${id}.wav` },
  audio: { id, format: 'wav', audibleSeconds: 4 },
  metadata: unknownMetadata,
  addedAt: '2026-12-13T10:00:00Z',
  tags: [],
}))

const composedGrid = (): Grid => {
  const outcome = composeSong({ library, filter: {}, complexity: { ...defaultComplexity, depth: 2 }, seed: 5 })
  if (outcome.type === 'failed') throw new Error(outcome.error.type)
  return outcome.value.grid
}

const handMade = applyAll({
  grid: emptyGrid,
  edits: [
    { type: 'add_track', path: [], track: { id: 't', name: 'Mine' } },
    { type: 'add_section', path: [], sectionId: 's', params: { name: 'Hook', bars: 8, tempo: own({ bpm: 100 }), key: own(unknownKey) } },
    { type: 'set_cell', path: [], sectionId: 's', trackId: 't', content: { type: 'loop', fragmentId: 'a' } },
  ],
})

describe('editsToReplace', () => {
  it('turns the current grid into the next one, nested grids included', () => {
    const next = composedGrid()
    expect(applyAll({ grid: handMade, edits: editsToReplace({ current: handMade, next }) })).toEqual(next)
  })

  it('builds from an empty grid, and clears to one', () => {
    const next = composedGrid()
    expect(applyAll({ grid: emptyGrid, edits: editsToReplace({ current: emptyGrid, next }) })).toEqual(next)
    expect(applyAll({ grid: next, edits: editsToReplace({ current: next, next: emptyGrid }) })).toEqual(emptyGrid)
  })

  it('carries how each cell plays its loop or its nested grid', () => {
    const tweak = { semitones: 1, pitch: 'keep', time: 'double', gainDb: -2 } as const
    const grid = composedGrid()
    const withTweaks = {
      ...grid,
      sections: grid.sections.map((section) => ({
        ...section,
        cells: Object.fromEntries(
          Object.entries(section.cells).map(([trackId, cell]) => [trackId, cell.type === 'empty' ? cell : { ...cell, tweak }]),
        ),
      })),
    }
    expect(JSON.stringify(withTweaks)).toContain('"tweak"')
    expect(applyAll({ grid: handMade, edits: editsToReplace({ current: handMade, next: withTweaks }) })).toEqual(withTweaks)
  })

  it('carries how many times a section repeats', () => {
    const [first, ...rest] = composedGrid().sections
    if (first === undefined) throw new Error('no section')
    const next = { ...composedGrid(), sections: [{ ...first, repeat: 3 }, ...rest] }
    expect(applyAll({ grid: handMade, edits: editsToReplace({ current: handMade, next }) })).toEqual(next)
  })

  it('replaces one nested grid and leaves the rest of the song as it is', () => {
    const path = [{ sectionId: 's', trackId: 't' }]
    const nesting = applyAll({
      grid: handMade,
      edits: [
        { type: 'add_track', path: [], track: { id: 'u', name: 'Other' } },
        { type: 'set_cell', path: [], sectionId: 's', trackId: 'u', content: { type: 'loop', fragmentId: 'b' } },
        { type: 'set_cell', path: [], sectionId: 's', trackId: 't', content: { type: 'section' } },
        { type: 'add_track', path, track: { id: 'old', name: 'Old' } },
        { type: 'set_grid_params', path, params: { tempo: own({ bpm: 70 }) } },
      ],
    })
    // Composed for the cell, it follows the section that holds it: what the grid it replaces had set goes.
    const next = { ...composedGrid(), params: inheritedParams }
    const replaced = applyAll({ grid: nesting, edits: editsToReplace({ current: nesting, path, next }) })
    expect(gridAt({ grid: replaced, path })).toEqual(next)
    expect(replaced.tracks).toEqual(nesting.tracks)
    expect(replaced.sections[0]?.cells['u']).toEqual({ type: 'loop', fragmentId: 'b' })
  })

  it('sets the tempo and key of the song, which its sections follow', () => {
    const next = composedGrid()
    expect(next.params.tempo.type).toBe('own')
    const edits = editsToReplace({ current: handMade, next })
    const firstSection = edits.findIndex(({ type }) => type === 'add_section')
    expect(edits.findIndex(({ type }) => type === 'set_grid_params')).toBeLessThan(firstSection)
    expect(applyAll({ grid: handMade, edits }).params).toEqual(next.params)
  })
})
