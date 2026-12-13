// Every track has its own thread colour: its waveforms take it, along the row.
// The colours are the --color-thread-N tokens. A track keeps the thread it was
// made with, so removing or adding another one never recolours it; tracks from
// before threads were kept fall back on their place in the grid.

import type { Grid, Track } from '../../domain/grid.ts'
import { threadCount } from '../../domain/thread.ts'

export type ThreadOfInput = { readonly track: Track; readonly trackIndex: number }

/** The class that sets --thread for the track. */
export const threadClass = (input: ThreadOfInput): string => `thread-${String(paletteSlotOf(input) + 1)}`

/** The thread for a new track of the grid: the colour its tracks wear least, the first of the palette on a tie. */
export const freeThread = (grid: Grid): number => {
  const worn = grid.tracks.map((track, trackIndex) => paletteSlotOf({ track, trackIndex }))
  const uses = Array.from({ length: threadCount }, (_, slot) => worn.filter((each) => each === slot).length)
  return uses.indexOf(Math.min(...uses))
}

const paletteSlotOf = ({ track, trackIndex }: ThreadOfInput): number =>
  Math.abs(Math.trunc(track.thread ?? trackIndex)) % threadCount
