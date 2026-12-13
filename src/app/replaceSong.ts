// Putting a composed grid in place of the song: the edits that replace it,
// each checked on the song as it becomes, then recorded as facts in order.
// Afterwards the song is corrected by hand like any other.

import type { Fact } from '../domain/facts.ts'
import { applyGridEdit, type Grid, type GridEdit } from '../domain/grid.ts'
import { editsToReplace } from '../domain/replaceGrid.ts'
import type { AppPorts } from './ports.ts'

export type ReplaceSongInput = {
  readonly ports: AppPorts
  /** The song as it is now. */
  readonly song: Grid
  readonly next: Grid
}

/** The facts recorded, in order. Nothing is recorded if an edit would not apply. */
export const replaceSong = async ({ ports, song, next }: ReplaceSongInput): Promise<readonly Fact[]> => {
  const edits = editsToReplace({ current: song, next })
  checkEdits({ song, edits })
  const facts = edits.map((edit): Fact => ({ type: 'grid_edited', at: ports.now(), edit }))
  // One at a time: the log keeps them in the order they apply.
  for (const fact of facts) await ports.store.appendFact(fact)
  return facts
}

type CheckEditsInput = { readonly song: Grid; readonly edits: readonly GridEdit[] }

// The edits come from two well-formed grids: one that does not apply is a bug, not a case to handle.
const checkEdits = ({ song, edits }: CheckEditsInput): void => {
  edits.reduce((grid, edit) => {
    const result = applyGridEdit({ grid, edit })
    if (result.type === 'failed') throw new Error(`Replacing the song: ${edit.type} does not apply (${result.error.type}).`)
    return result.value
  }, song)
}
