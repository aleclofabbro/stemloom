// Changing the song: an edit that applies becomes a fact; one that does not
// comes back with its problem, and nothing is recorded.

import type { Fact } from '../domain/facts.ts'
import { applyGridEdit, type Grid, type GridEdit, type GridEditProblem } from '../domain/grid.ts'
import { ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'

export type EditGridInput = {
  readonly ports: AppPorts
  /** The song as it is now: the edit is checked against it. */
  readonly song: Grid
  readonly edit: GridEdit
}

export const editGrid = async ({ ports, song, edit }: EditGridInput): Promise<Result<Fact, GridEditProblem>> => {
  const checked = applyGridEdit({ grid: song, edit })
  if (checked.type === 'failed') return checked
  const fact: Fact = { type: 'grid_edited', at: ports.now(), edit }
  await ports.store.appendFact(fact)
  return ok(fact)
}
