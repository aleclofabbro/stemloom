// Putting a loop in a cell without dragging it: one of the two is picked,
// then the other. A loop of the library is picked and cells are pressed, as
// many as it should fill; or a filled cell is picked, to move or copy, and one
// cell is pressed; or a cell asks for a loop, and one is chosen in the
// library. The same presses work with a finger, a mouse and the keyboard.

import type { FragmentId } from '../domain/fragment.ts'
import type { GridPath, GridStep } from '../domain/grid.ts'

export type Placing =
  | { readonly type: 'nothing' }
  /** A loop of the library, on its way to the cells pressed next. */
  | { readonly type: 'fragment'; readonly fragmentId: FragmentId; readonly name: string }
  /** What a cell holds, on its way to another cell of the same grid: moved there, or copied when it `stays`. */
  | {
      readonly type: 'cell'
      readonly path: GridPath
      readonly from: GridStep
      readonly name: string
      readonly stays: boolean
    }
  /** A cell waiting for the loop chosen next in the library. */
  | { readonly type: 'loop_for_cell'; readonly path: GridPath; readonly cell: GridStep; readonly label: string }

export const placingNothing: Placing = { type: 'nothing' }

/** What the bar above the grid says while something is being placed. */
export const explainPlacing = (placing: Exclude<Placing, { readonly type: 'nothing' }>): string => {
  switch (placing.type) {
    case 'fragment':
      return `Placing ${placing.name}: press the cells it goes in.`
    case 'cell':
      return `${placing.stays ? 'Copying' : 'Moving'} ${placing.name}: press the cell it goes to.`
    case 'loop_for_cell':
      return `Choose a loop in the library for ${placing.label}.`
  }
}
