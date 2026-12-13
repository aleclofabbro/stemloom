// The thread of a track is its colour in the grid, as a slot of a small
// palette. A composed song gives each instrument the thread of its family, so
// the drums wear the same colour song after song, wherever their track lands.

/** How many threads there are: the --color-thread-N tokens. */
export const threadCount = 5

// Families of instruments that read as one voice of an arrangement.
const families: readonly (readonly string[])[] = [
  ['drums', 'drum', 'kick', 'snare', 'hats', 'hihat', 'perc', 'percussion'],
  ['bass', 'sub'],
  ['keys', 'piano', 'chords', 'guitar'],
  ['pad', 'strings', 'brass', 'synth'],
  ['lead', 'pluck', 'arp', 'vocals', 'vox', 'fx'],
]

/**
 * A thread for each instrument, in order. An instrument takes the thread of
 * its family; one whose thread is taken (two tracks of drums) or that belongs
 * to no family takes the next one free, while there is one.
 */
export const threadsOfInstruments = (instruments: readonly (string | undefined)[]): readonly number[] =>
  instruments.reduce<readonly number[]>((taken, instrument) => {
    const wanted = familyOf(instrument) ?? 0
    const order = Array.from({ length: threadCount }, (_, step) => (wanted + step) % threadCount)
    return [...taken, order.find((thread) => !taken.includes(thread)) ?? wanted]
  }, [])

const familyOf = (instrument: string | undefined): number | undefined => {
  const family = families.findIndex((words) => instrument !== undefined && words.includes(instrument.toLowerCase()))
  return family < 0 ? undefined : family
}
