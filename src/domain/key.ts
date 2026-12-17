// Musical keys: reading them as packs write them, and the shift that brings a
// loop into the key of a section.

import type { Pitch } from './instrument.ts'
import type { Known } from './known.ts'

/** A note without octave: 0 = C, 1 = C♯ … 11 = B. */
export type PitchClass = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

export type Mode = 'major' | 'minor'

export type MusicalKey = { readonly tonic: PitchClass; readonly mode: Mode }

/** What is known of the key of a fragment or of a section. */
export type KeyState = { readonly type: 'declared'; readonly key: MusicalKey } | { readonly type: 'unknown' }

export const unknownKey: KeyState = { type: 'unknown' }

export const declaredKey = (key: MusicalKey): KeyState => ({ type: 'declared', key })

/** What a fragment's metadata knows of its key, as a section reads it: declared or estimated, a key all the same. */
export const keyStateOf = (key: Known<MusicalKey>): KeyState => (key.type === 'unknown' ? unknownKey : declaredKey(key.value))

// --- reading keys ------------------------------------------------------------------

// Tonic, optional accidental, optional space, mode: "Am", "C#min", "F maj", "Bb minor".
// A bare note letter is not a key: in a name it is too often something else ("Take B").
const keyPattern = String.raw`([A-G])([#♯b♭]?)\s?(major|minor|maj|min|m)`

const wholeKey = new RegExp(String.raw`^${keyPattern}$`, 'i')
const keyInText = new RegExp(String.raw`(?<![\p{L}\d#♯])${keyPattern}(?![\p{L}\d])`, 'giu')

/** A key written on its own, such as "Am" or "F# major"; undefined if it is not one. */
export const readKey = (text: string): MusicalKey | undefined => {
  const match = wholeKey.exec(text.trim())
  return match === null ? undefined : keyOfMatch(match)
}

/** Every key written inside a longer text, such as a file name. */
export const keysIn = (text: string): readonly MusicalKey[] =>
  [...text.matchAll(keyInText)].flatMap((match) => keyOfMatch(match) ?? [])

const letterPitches: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

const accidentalShifts: Readonly<Record<string, number>> = { '': 0, '#': 1, '♯': 1, b: -1, '♭': -1 }

// The pattern is case-insensitive for the mode words; the tonic must be a capital
// letter, and a lone "M" is refused (major or minor? packs disagree).
const keyOfMatch = (match: RegExpMatchArray): MusicalKey | undefined => {
  const [, letter = '', accidental = '', modeWord = ''] = match
  const pitch = letterPitches[letter]
  const shift = accidentalShifts[accidental]
  if (pitch === undefined || shift === undefined || modeWord === 'M') return undefined
  return { tonic: pitchClassOf(pitch + shift), mode: modeWord.toLowerCase().startsWith('maj') ? 'major' : 'minor' }
}

const pitchClassOf = (semitones: number): PitchClass => (((semitones % 12) + 12) % 12) as PitchClass

const noteNames = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const

/** Short name of a key, as packs write it: "Am", "F#", "C". */
export const keyName = ({ tonic, mode }: MusicalKey): string => `${noteNames[tonic]}${mode === 'minor' ? 'm' : ''}`

/** Name of a key in words, as a prompt says it: "A minor", "F# major". */
export const keySpokenName = ({ tonic, mode }: MusicalKey): string => `${noteNames[tonic]} ${mode}`

const pitchClasses = noteNames.map((_, index) => pitchClassOf(index))

/** The 24 keys, majors first, each from C up: what a key picker offers. */
export const allKeys: readonly MusicalKey[] = (['major', 'minor'] as const).flatMap((mode) =>
  pitchClasses.map((tonic) => ({ tonic, mode })),
)

// --- transposition ------------------------------------------------------------------

/** Why a loop keeps its notes: drums have none to move, a key is missing, or its cell keeps them. */
export type KeepOriginalReason = 'unpitched' | 'loop_key_unknown' | 'section_key_unknown' | 'kept_by_cell'

/** How a loop is pitched in a section. A zero shift means it is already in key. */
export type Transposition =
  | { readonly type: 'transpose'; readonly semitones: number }
  | { readonly type: 'keep_original'; readonly reason: KeepOriginalReason }

export type TranspositionInput = {
  readonly loopKey: KeyState
  /** Drums and percussion: never transposed, whatever key they declare. */
  readonly loopPitch: Pitch
  readonly sectionKey: KeyState
}

/**
 * The shortest shift from the loop key to the section key, from -6 to +5 semitones.
 *
 * - Modes: a key is compared through its relative major, so A minor in C major
 *   needs no shift and A minor in G major goes down 5. The loop keeps its own mode.
 * - Tritone: a shift of 6 goes down (-6). Pitching down keeps voices and
 *   transients more natural than pitching up the same amount.
 * - Drums and percussion have no notes to move: left as they are, key or not.
 * - A section without a key transposes nothing. In a section with one, a loop
 *   of unknown key is left as it is: the reason says which, so the cell can
 *   flag the loop that stays out of key.
 */
export const transpositionFor = ({ loopKey, loopPitch, sectionKey }: TranspositionInput): Transposition => {
  if (loopPitch === 'unpitched') return { type: 'keep_original', reason: 'unpitched' }
  if (sectionKey.type === 'unknown') return { type: 'keep_original', reason: 'section_key_unknown' }
  if (loopKey.type === 'unknown') return { type: 'keep_original', reason: 'loop_key_unknown' }
  return { type: 'transpose', semitones: shortestShift({ from: loopKey.key, to: sectionKey.key }) }
}

/** The shift to apply, in semitones: none for a loop kept as it is. */
export const semitonesOf = (transposition: Transposition): number =>
  transposition.type === 'transpose' ? transposition.semitones : 0

/** True when the two keys use the same notes: the same key, or relative major and minor. */
export const shareNotes = ({ a, b }: { readonly a: MusicalKey; readonly b: MusicalKey }): boolean =>
  relativeMajorTonic(a) === relativeMajorTonic(b)

type ShiftInput = { readonly from: MusicalKey; readonly to: MusicalKey }

const shortestShift = ({ from, to }: ShiftInput): number => {
  const upward = pitchClassOf(relativeMajorTonic(to) - relativeMajorTonic(from))
  return upward >= 6 ? upward - 12 : upward
}

// A minor key shares its notes with the major key a minor third above it.
const relativeMajorTonic = ({ tonic, mode }: MusicalKey): PitchClass =>
  mode === 'major' ? tonic : pitchClassOf(tonic + 3)
