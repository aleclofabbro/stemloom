// What an instrument name says about how it plays in a key: drums and
// percussion have no pitch to move, so they are never transposed and never
// lack a key.

/** Whether a fragment's notes belong to a key. */
export type Pitch = 'pitched' | 'unpitched'

// As file names and stem separations write them.
const unpitchedInstruments: ReadonlySet<string> = new Set([
  'drums', 'drum', 'kick', 'snare', 'hats', 'hat', 'hihat', 'perc', 'percussion', 'clap', 'cymbal', 'shaker', 'tom',
])

/** Unpitched for drums and percussion; anything else, or an unknown instrument, is pitched. */
export const pitchOf = (instrument: string | undefined): Pitch =>
  instrument !== undefined && unpitchedInstruments.has(instrument.toLowerCase()) ? 'unpitched' : 'pitched'
