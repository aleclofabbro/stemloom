// Putting a composed grid in place of the song, or of one nested grid of it: the edits that replace it,
// each checked on the song as it becomes, then recorded as facts in order and
// all at once: the log never holds half a song. Afterwards the song is
// corrected by hand like any other.

import type { Fact } from '../domain/facts.ts'
import { applyGridEdit, type Grid, type GridEdit, type GridPath } from '../domain/grid.ts'
import { editsToReplace } from '../domain/replaceGrid.ts'
import type { AppPorts } from './ports.ts'

export type ReplaceSongInput = {
  readonly ports: AppPorts
  /** The song as it is now. */
  readonly song: Grid
  /** The grid of the song to replace: a nested one, or the song itself when left out. */
  readonly path?: GridPath | undefined
  readonly next: Grid
  /** The seed a composition came from: recorded with it, so Reshuffle goes on from there after a reload. */
  readonly seed?: number | undefined
}

/** The facts recorded, in order. Nothing is recorded if an edit would not apply, or if the log refuses any of them. */
export const replaceSong = async ({ ports, song, path, next, seed }: ReplaceSongInput): Promise<readonly Fact[]> => {
  const facts = factsToReplaceSong({ ports, song, path, next, seed })
  await ports.store.appendFacts(facts)
  return facts
}

export type FactsToReplaceSongInput = Omit<ReplaceSongInput, 'ports'> & { readonly ports: Pick<AppPorts, 'now'> }

/** The same facts, not yet recorded: for a use case that records them together with others. */
export const factsToReplaceSong = ({ ports, song, path = [], next, seed }: FactsToReplaceSongInput): readonly Fact[] => {
  const edits = editsToReplace({ current: song, path, next })
  checkEdits({ song, edits })
  const at = ports.now()
  return [
    ...edits.map((edit): Fact => ({ type: 'grid_edited', at, edit })),
    ...(seed === undefined ? [] : [{ type: 'song_composed', at, path, seed } as const]),
  ]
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
