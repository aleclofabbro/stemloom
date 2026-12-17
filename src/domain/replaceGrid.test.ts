import { describe, expect, it } from 'vitest'
import { composeSong, defaultComplexity } from './compose.ts'
import { unknownMetadata, type Fragment } from './fragment.ts'
import { applyGridEdit, emptyGrid, gridAt, type Grid, type GridEdit } from './grid.ts'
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
    { type: 'add_section', path: [], sectionId: 's', params: { name: 'Hook', bars: 8, tempo: { bpm: 100 }, key: unknownKey } },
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
      ],
    })
    const next = composedGrid()
    const replaced = applyAll({ grid: nesting, edits: editsToReplace({ current: nesting, path, next }) })
    expect(gridAt({ grid: replaced, path })).toEqual(next)
    expect(replaced.tracks).toEqual(nesting.tracks)
    expect(replaced.sections[0]?.cells['u']).toEqual({ type: 'loop', fragmentId: 'b' })
  })
})
