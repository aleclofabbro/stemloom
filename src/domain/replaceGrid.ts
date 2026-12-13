// Replacing the song with another grid as ordinary edits: everything there is
// removed, then the new grid is built track by track, section by section, cell
// by cell, nested grids included. Recorded as facts, it can be undone or
// corrected like any change made by hand.

import { cellAt, type Cell, type Grid, type GridEdit, type GridPath, type Section, type Track } from './grid.ts'

export type ReplaceGridInput = { readonly current: Grid; readonly next: Grid }

/** Applied in order to the current grid, these edits give the next one. */
export const editsToReplace = ({ current, next }: ReplaceGridInput): readonly GridEdit[] => [
  ...editsToClear(current),
  ...editsToBuild({ grid: next, path: [] }),
]

const editsToClear = (grid: Grid): readonly GridEdit[] => [
  ...grid.tracks.map(({ id }): GridEdit => ({ type: 'remove_track', path: [], trackId: id })),
  ...grid.sections.map(({ id }): GridEdit => ({ type: 'remove_section', path: [], sectionId: id })),
]

type BuildInput = { readonly grid: Grid; readonly path: GridPath }

/** The edits that build the grid at the path, from an empty one there. */
const editsToBuild = ({ grid, path }: BuildInput): readonly GridEdit[] => [
  ...grid.tracks.map((track): GridEdit => ({ type: 'add_track', path, track })),
  ...grid.sections.map(
    ({ id, name, bars, tempo, key }): GridEdit => ({
      type: 'add_section',
      path,
      sectionId: id,
      params: { name, bars, tempo, key },
    }),
  ),
  ...grid.sections.flatMap((section) =>
    grid.tracks.flatMap((track) => editsToFill({ path, section, track, cell: cellAt({ section, trackId: track.id }) })),
  ),
]

type FillInput = {
  readonly path: GridPath
  readonly section: Section
  readonly track: Track
  readonly cell: Cell
}

/** A loop is set; a nested grid is opened, then built inside; an empty cell needs nothing. */
const editsToFill = ({ path, section, track, cell }: FillInput): readonly GridEdit[] => {
  const at = { path, sectionId: section.id, trackId: track.id }
  switch (cell.type) {
    case 'empty':
      return []
    case 'loop':
      return [{ type: 'set_cell', ...at, content: { type: 'loop', fragmentId: cell.fragmentId } }]
    case 'section':
      return [
        { type: 'set_cell', ...at, content: { type: 'section' } },
        ...editsToBuild({ grid: cell.grid, path: [...path, { sectionId: section.id, trackId: track.id }] }),
      ]
  }
}
