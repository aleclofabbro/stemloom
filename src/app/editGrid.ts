// Changing the song: edits that apply become facts; if one does not, it comes
// back with its problem, and nothing is recorded. Edits made by one gesture
// are recorded together, at the same moment: one step to undo.

import type { Fact } from '../domain/facts.ts'
import { applyGridEdit, type Grid, type GridEdit, type GridEditProblem } from '../domain/grid.ts'
import { ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'

export type EditGridInput = {
  readonly ports: AppPorts
  /** The song as it is now: the edits are checked against it, each on what the one before left. */
  readonly song: Grid
  readonly edits: readonly GridEdit[]
}

export const editGrid = async ({ ports, song, edits }: EditGridInput): Promise<Result<readonly Fact[], GridEditProblem>> => {
  const checked = edits.reduce<Result<Grid, GridEditProblem>>(
    (grid, edit) => (grid.type === 'failed' ? grid : applyGridEdit({ grid: grid.value, edit })),
    ok(song),
  )
  if (checked.type === 'failed') return checked
  const at = ports.now()
  const facts = edits.map((edit): Fact => ({ type: 'grid_edited', at, edit }))
  await ports.store.appendFacts(facts)
  return ok(facts)
}
