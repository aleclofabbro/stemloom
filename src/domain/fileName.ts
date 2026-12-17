// What the name of a pack loop says about it: "Drill 90BPM 4Bars Sub Loop Am.wav",
// "Groove_120 bpm_C#min_bass.mp3": tempo, bars, key, instrument and genre. Only
// what is written is read: anything missing, or written twice with different
// values, stays unknown (a genre named twice is the first one).

import type { FragmentMetadata } from './fragment.ts'
import { declaredGenreIn } from './genre.ts'
import { keysIn, type MusicalKey } from './key.ts'
import { declaredIfAny, unknown } from './known.ts'

export const metadataFromFileName = (fileName: string): FragmentMetadata => {
  const name = fragmentNameOfFile(fileName)
  const by = 'file_name'
  return {
    bpm: declaredIfAny({ value: bpmIn(name), by }),
    bars: declaredIfAny({ value: barsIn(name), by }),
    meter: unknown,
    key: declaredIfAny({ value: keyIn(name), by }),
    instrument: declaredIfAny({ value: instrumentIn(name), by }),
    genre: declaredGenreIn({ text: name, by }),
    conform: 'stretch',
  }
}

/** The name a file gets in the library: its own, without the extension. */
export const fragmentNameOfFile = (fileName: string): string => withoutExtension(fileName)

// --- tempo and bars ------------------------------------------------------------------

const plausibleBpm = { min: 40, max: 300 } as const
const plausibleBars = { min: 1, max: 64 } as const

const bpmIn = (name: string): number | undefined => {
  const bpm = theOnlyValue(numbersBefore({ name, unit: 'bpm' }))
  return bpm !== undefined && bpm >= plausibleBpm.min && bpm <= plausibleBpm.max ? bpm : undefined
}

const barsIn = (name: string): number | undefined => {
  const bars = theOnlyValue(numbersBefore({ name, unit: 'bars?' }))
  return bars !== undefined && Number.isInteger(bars) && bars >= plausibleBars.min && bars <= plausibleBars.max
    ? bars
    : undefined
}

type NumbersBeforeInput = { readonly name: string; /** A regular expression source. */ readonly unit: string }

// "90BPM", "90 bpm", "90-bpm", "4Bars", "8 bar"; not "x90bpm", not "bpm90".
const numbersBefore = ({ name, unit }: NumbersBeforeInput): readonly number[] => {
  const pattern = new RegExp(String.raw`(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*-?\s*${unit}(?!\p{L})`, 'giu')
  return [...name.matchAll(pattern)].map((match) => Number(match[1]))
}

// --- key ---------------------------------------------------------------------------------

const keyIn = (name: string): MusicalKey | undefined => {
  const keys = keysIn(name)
  const [first] = keys
  return first !== undefined && keys.every((key) => sameKey({ a: key, b: first })) ? first : undefined
}

const sameKey = ({ a, b }: { readonly a: MusicalKey; readonly b: MusicalKey }): boolean =>
  a.tonic === b.tonic && a.mode === b.mode

// --- instrument ------------------------------------------------------------------------------

// The stem names of the separation, read as a suffix: "…_bass", "…-vocals".
const stemNames = new Set(['vocals', 'drums', 'bass', 'guitar', 'piano', 'other', 'instrumental'])

// Words that name an instrument anywhere in the name: "Sub Loop", "Drum Loop".
const instrumentWords = new Set([
  'bass', 'sub', 'drums', 'drum', 'kick', 'snare', 'hats', 'hihat', 'perc', 'percussion', 'pad', 'keys',
  'piano', 'guitar', 'synth', 'lead', 'chords', 'arp', 'pluck', 'strings', 'brass', 'vocals', 'vox', 'fx',
])

const instrumentIn = (name: string): string | undefined => {
  const stem = /[_-]([\p{L}]+)$/u.exec(name)?.[1]?.toLowerCase()
  if (stem !== undefined && stemNames.has(stem)) return stem
  return wordsOf(name).find((word) => instrumentWords.has(word))
}

const wordsOf = (name: string): readonly string[] =>
  name
    .toLowerCase()
    .split(/[^\p{L}]+/u)
    .filter((word) => word !== '')

// --- helpers -------------------------------------------------------------------------------

const withoutExtension = (fileName: string): string => fileName.replace(/\.[a-z\d]{2,4}$/i, '')

/** The value when the list holds one, written once or several times; undefined otherwise. */
const theOnlyValue = (values: readonly number[]): number | undefined => {
  const distinct = new Set(values)
  return distinct.size === 1 ? values[0] : undefined
}
