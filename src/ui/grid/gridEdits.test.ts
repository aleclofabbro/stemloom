import { describe, expect, it } from 'vitest'
import { applyGridEdit, emptyGrid, gridAt, inheritedParams, own, type Grid, type GridEdit } from '../../domain/grid.ts'
import { unknownKey } from '../../domain/key.ts'
import { editsToNest, lossOf } from './gridEdits.ts'

const build = (edits: readonly GridEdit[]): Grid =>
  edits.reduce((grid, edit) => {
    const result = applyGridEdit({ grid, edit })
    if (result.type === 'failed') throw new Error(`${edit.type}: ${result.error.type}`)
    return result.value
  }, emptyGrid)

const verse = { name: 'Verse', bars: 8, tempo: own({ bpm: 90 }), key: own(unknownKey) }
const full = { sectionId: 'verse', trackId: 'drums' }
const free = { sectionId: 'verse', trackId: 'bass' }

const grid = build([
  { type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } },
  { type: 'add_track', path: [], track: { id: 'bass', name: 'Bass' } },
  { type: 'add_section', path: [], sectionId: 'verse', params: verse },
  { type: 'set_cell', path: [], ...full, content: { type: 'loop', fragmentId: 'f' } },
])

describe('lossOf', () => {
  it('says what a removal took away', () => {
    expect(lossOf({ grid, edit: { type: 'remove_track', trackId: 'drums' } })).toBe('Removed Drums.')
    expect(lossOf({ grid, edit: { type: 'remove_section', sectionId: 'verse' } })).toBe('Removed Verse.')
  })

  it('says when a cell that held something is cleared or filled again', () => {
    expect(lossOf({ grid, edit: { type: 'set_cell', ...full, content: { type: 'empty' } } })).toBe('Cleared Drums in Verse.')
    expect(lossOf({ grid, edit: { type: 'set_cell', ...full, content: { type: 'loop', fragmentId: 'g' } } })).toBe(
      'Replaced what was in Drums in Verse.',
    )
    expect(lossOf({ grid, edit: { type: 'copy_cell', from: free, to: full } })).toBe('Replaced what was in Drums in Verse.')
  })

  it('says nothing of an edit that takes nothing away', () => {
    const harmless = [
      { type: 'set_cell', ...free, content: { type: 'loop', fragmentId: 'g' } },
      { type: 'move_cell', from: full, to: free },
      { type: 'move_cell', from: full, to: full },
      { type: 'rename_track', trackId: 'drums', name: 'Kit' },
    ] as const
    expect(harmless.map((edit) => lossOf({ grid, edit }))).toEqual(Array(4).fill(undefined))
  })
})

describe('editsToNest', () => {
  it('makes the cell a nested section of one track and one section, at the bars around it, following its tempo and key', () => {
    const [section] = grid.sections
    if (section === undefined) throw new Error('no section')
    const ids = ['t1', 's1']
    const edits = editsToNest({ section, at: free, newId: () => ids.shift() ?? 'more' })
    const nested = gridAt({ grid: buildOn(grid, edits.map(({ below, ...edit }): GridEdit => ({ ...edit, path: below ?? [] }))), path: [free] })
    expect(nested?.tracks).toEqual([{ id: 't1', name: 'Track 1', thread: 0 }])
    expect(nested?.sections).toEqual([{ id: 's1', name: 'Section 1', bars: 8, ...inheritedParams, cells: {} }])
    expect(nested?.params).toEqual(inheritedParams)
  })
})

const buildOn = (from: Grid, edits: readonly GridEdit[]): Grid =>
  edits.reduce((current, edit) => {
    const result = applyGridEdit({ grid: current, edit })
    if (result.type === 'failed') throw new Error(`${edit.type}: ${result.error.type}`)
    return result.value
  }, from)
