// Edits as the grid components make them: on the grid in view, whose path
// (the song, or a nested section) is added where the view is known. One
// gesture can be several edits: they are recorded together, one step to undo.

import {
  cellAt,
  emptyGrid,
  newSectionParams,
  newTrackName,
  type Grid,
  type GridEdit,
  type GridPath,
  type GridStep,
  type Section,
} from '../../domain/grid.ts'

type WithoutPath<Edit> = Edit extends unknown ? Omit<Edit, 'path'> : never

export type GridEditHere = WithoutPath<GridEdit> & {
  /** For an edit inside a nested grid of the grid in view: the way down to it. None is the grid in view. */
  readonly below?: GridPath
}

export type EditsToNestInput = {
  /** The section the cell is in: the nested grid starts at its bars, and follows its tempo and key. */
  readonly section: Pick<Section, 'bars'>
  readonly at: GridStep
  readonly newId: () => string
}

/** The cell becomes a nested section ready to take a loop: one track and one section, not an empty grid to set up first. */
export const editsToNest = ({ section, at, newId }: EditsToNestInput): readonly GridEditHere[] => [
  { type: 'set_cell', ...at, content: { type: 'section' } },
  { type: 'add_track', below: [at], track: { id: newId(), name: newTrackName(emptyGrid), thread: 0 } },
  {
    type: 'add_section',
    below: [at],
    sectionId: newId(),
    params: newSectionParams({ grid: emptyGrid, enclosing: section }),
  },
]

export type LossOfInput = { readonly grid: Grid; readonly edit: GridEditHere }

/** What an edit takes away from the grid, in a sentence worth saying with the way back; undefined when it takes nothing. */
export const lossOf = ({ grid, edit }: LossOfInput): string | undefined => {
  if (edit.below !== undefined) return undefined
  switch (edit.type) {
    case 'remove_track':
      return removed(grid.tracks.find(({ id }) => id === edit.trackId)?.name)
    case 'remove_section':
      return removed(grid.sections.find(({ id }) => id === edit.sectionId)?.name)
    case 'set_cell': {
      if (isEmptyAt({ grid, at: edit })) return undefined
      const label = cellLabelOf({ grid, at: edit })
      return edit.content.type === 'empty' ? `Cleared ${label}.` : `Replaced what was in ${label}.`
    }
    case 'move_cell':
    case 'copy_cell':
      return isEmptyAt({ grid, at: edit.to }) || isSameCell(edit) ? undefined : `Replaced what was in ${cellLabelOf({ grid, at: edit.to })}.`
    default:
      return undefined
  }
}

type CellInGrid = { readonly grid: Grid; readonly at: GridStep }

/** "Drums in Verse": how a cell is named, to the eye and to assistive technology. */
export const cellLabelOf = ({ grid, at }: CellInGrid): string => {
  const track = grid.tracks.find(({ id }) => id === at.trackId)
  const section = grid.sections.find(({ id }) => id === at.sectionId)
  return `${track?.name ?? '?'} in ${section?.name ?? '?'}`
}

const removed = (name: string | undefined): string | undefined => (name === undefined ? undefined : `Removed ${name}.`)

const isEmptyAt = ({ grid, at }: CellInGrid): boolean => {
  const section = grid.sections.find(({ id }) => id === at.sectionId)
  return section === undefined || cellAt({ section, trackId: at.trackId }).type === 'empty'
}

const isSameCell = ({ from, to }: { readonly from: GridStep; readonly to: GridStep }): boolean =>
  from.sectionId === to.sectionId && from.trackId === to.trackId
