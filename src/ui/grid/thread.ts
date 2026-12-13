// Every track of a grid has its own thread colour: its waveforms take it, row
// by row. The colours are the --color-thread-N tokens; after the last one they
// start again.

const threadCount = 5

/** The class that sets --thread for the track at this place in its grid. */
export const threadClass = (trackIndex: number): string => `thread-${String((trackIndex % threadCount) + 1)}`
