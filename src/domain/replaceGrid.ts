// Replacing the song, or a nested grid of it, with another grid as ordinary edits: everything there is
// removed, then the new grid is built: its tempo and key, then track by track,
// section by section, cell by cell, nested grids included. Recorded as facts, it can be undone or
// corrected like any change made by hand.

import {
  cellAt,
  emptyGrid,
  gridAt,
  playedOnce,
  repeatOf,
  type Cell,
  type Grid,
  type GridEdit,
  type GridParams,
  type GridPath,
  type Section,
  type Track,
} from './grid.ts'

export type ReplaceGridInput = {
  /** The song as it is. */
  readonly current: Grid
  /** Which grid of the song is replaced: the song itself, or a nested one. None is the song. */
  readonly path?: GridPath | undefined
  readonly next: Grid
}

/** Applied in order to the current song, these edits put the next grid at the path; the rest of the song stays. */
export const editsToReplace = ({ current, path = [], next }: ReplaceGridInput): readonly GridEdit[] => [
  ...editsToClear({ grid: gridAt({ grid: current, path }) ?? emptyGrid, path }),
  ...editsToBuild({ grid: next, path, made: false }),
]

type ClearInput = { readonly grid: Grid; readonly path: GridPath }

const editsToClear = ({ grid, path }: ClearInput): readonly GridEdit[] => [
  ...grid.tracks.map(({ id }): GridEdit => ({ type: 'remove_track', path, trackId: id })),
  ...grid.sections.map(({ id }): GridEdit => ({ type: 'remove_section', path, sectionId: id })),
]

type BuildInput = ClearInput & {
  /** Just made by opening a cell: it follows its section, and has nothing to clear. */
  readonly made: boolean
}

/** The edits that build the grid at the path, from an empty one there. */
const editsToBuild = ({ grid, path, made }: BuildInput): readonly GridEdit[] => [
  ...editsToSet({ params: grid.params, path, made }),
  ...grid.tracks.map((track): GridEdit => ({ type: 'add_track', path, track })),
  ...grid.sections.map(
    ({ id, name, bars, tempo, key }): GridEdit => ({
      type: 'add_section',
      path,
      sectionId: id,
      params: { name, bars, tempo, key },
    }),
  ),
  ...grid.sections
    .filter((section) => repeatOf(section) !== playedOnce)
    .map((section): GridEdit => ({ type: 'set_section_repeat', path, sectionId: section.id, repeat: repeatOf(section) })),
  ...grid.sections.flatMap((section) =>
    grid.tracks.flatMap((track) => editsToFill({ path, section, track, cell: cellAt({ section, trackId: track.id }) })),
  ),
]

type SetInput = { readonly params: GridParams; readonly path: GridPath; readonly made: boolean }

// Before the sections, which may follow them. A grid just made already follows its section.
const editsToSet = ({ params, path, made }: SetInput): readonly GridEdit[] =>
  made && params.tempo.type === 'inherited' && params.key.type === 'inherited'
    ? []
    : [{ type: 'set_grid_params', path, params }]

type FillInput = {
  readonly path: GridPath
  readonly section: Section
  readonly track: Track
  readonly cell: Cell
}

/** A loop is set; a nested grid is opened, then built inside; an empty cell needs nothing. Then its tweak, if it has one. */
const editsToFill = ({ path, section, track, cell }: FillInput): readonly GridEdit[] => {
  const at = { path, sectionId: section.id, trackId: track.id }
  switch (cell.type) {
    case 'empty':
      return []
    case 'loop':
      return [{ type: 'set_cell', ...at, content: { type: 'loop', fragmentId: cell.fragmentId } }, ...editsToTweak({ at, cell })]
    case 'section':
      return [
        { type: 'set_cell', ...at, content: { type: 'section' } },
        ...editsToBuild({ grid: cell.grid, path: [...path, { sectionId: section.id, trackId: track.id }], made: true }),
        ...editsToTweak({ at, cell }),
      ]
  }
}

type TweakInput = {
  readonly at: Pick<Extract<GridEdit, { readonly type: 'set_cell_tweak' }>, 'path' | 'sectionId' | 'trackId'>
  readonly cell: Cell
}

const editsToTweak = ({ at, cell }: TweakInput): readonly GridEdit[] =>
  cell.type !== 'empty' && cell.tweak !== undefined ? [{ type: 'set_cell_tweak', ...at, tweak: cell.tweak }] : []
