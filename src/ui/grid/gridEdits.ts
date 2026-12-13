// Edits as the grid components make them: on the grid in view, whose path
// (the song, or a nested section) is added where the view is known.

import type { GridEdit } from '../../domain/grid.ts'

type WithoutPath<Edit> = Edit extends unknown ? Omit<Edit, 'path'> : never

export type GridEditHere = WithoutPath<GridEdit>
