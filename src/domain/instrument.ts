// What an instrument name says about how it plays in a key: drums and
// percussion have no pitch to move, so they are never transposed and never
// lack a key.

import { declared, unknown, type Known } from './known.ts'

/** Whether a fragment's notes belong to a key. */
export type Pitch = 'pitched' | 'unpitched'

// As file names and stem separations write them.
const unpitchedInstruments: ReadonlySet<string> = new Set([
  'drums', 'drum', 'kick', 'snare', 'hats', 'hat', 'hihat', 'perc', 'percussion', 'clap', 'cymbal', 'shaker', 'tom',
])

/** Unpitched for drums and percussion; anything else, or an unknown instrument, is pitched. */
export const pitchOf = (instrument: string | undefined): Pitch =>
  instrument !== undefined && unpitchedInstruments.has(instrument.toLowerCase()) ? 'unpitched' : 'pitched'

/** The instruments a picker suggests, beside those the library has. */
export const commonInstruments: readonly string[] = [
  'drums', 'percussion', 'bass', 'keys', 'piano', 'guitar', 'pad', 'lead', 'synth', 'strings', 'vocals', 'fx',
]

/** An instrument typed by hand, lower case: declared, whatever it says; blank clears it. */
export const typedInstrument = (typed: string): Known<string> => {
  const instrument = typed.trim().replace(/\s+/g, ' ').toLowerCase()
  return instrument === '' ? unknown : declared({ value: instrument, by: 'user' })
}
