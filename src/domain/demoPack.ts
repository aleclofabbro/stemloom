// The demo pack: a dozen short loops written here as notes and drum hits, not
// recorded anywhere. With them a first visit has something to compose from
// before any file is dropped or any key is entered. Two genres, each with its
// own tempo and key, so that the library's filters have something to tell apart.
//
// A loop is a score on a grid of sixteenth notes: what plays, when and for how
// long. How a kick or an electric piano sounds is the synth's business.

import { commonTime } from './bars.ts'
import type { FragmentMetadata } from './fragment.ts'
import type { Genre } from './genre.ts'
import type { MusicalKey } from './key.ts'
import { declared } from './known.ts'
import type { TagName } from './tags.ts'

// --- a loop as a score ---------------------------------------------------------------------------

export type DemoDrum = 'kick' | 'snare' | 'hat' | 'clap' | 'rim'

export type DemoTimbre = 'bass' | 'keys' | 'pluck' | 'pad' | 'stab'

/** Steps are sixteenth notes from the start of the loop; a level goes from 0 to 1. */
export type DemoSound =
  | { readonly type: 'drum'; readonly drum: DemoDrum; readonly step: number; readonly level: number }
  | {
      readonly type: 'tone'
      readonly timbre: DemoTimbre
      readonly step: number
      /** How long the note is held, in steps. */
      readonly steps: number
      /** The pitch as a MIDI note number: 69 is the A above middle C. */
      readonly midi: number
      readonly level: number
    }

export type DemoLoop = {
  /** Stable from visit to visit: the pack is added once, however often it is asked for. */
  readonly id: string
  readonly name: string
  /** What it plays in a song and how it feels: the library groups them as `role/…` and `mood/…`. */
  readonly tags: readonly TagName[]
  readonly instrument: string
  readonly genre: Genre
  readonly bpm: number
  readonly key: MusicalKey
  /** Whole bars of 4/4. */
  readonly bars: number
  /** How late every second sixteenth plays, as a share of a step: 0 is straight. */
  readonly swing: number
  /** How loud the loop is at its loudest, from 0 to 1: drums in front, a pad behind. */
  readonly peak: number
  readonly sounds: readonly DemoSound[]
}

export const stepsPerBar = 16

/** What the library knows of a demo loop: everything, since it was written with it. */
export const demoMetadataOf = ({ bpm, key, bars, instrument, genre }: DemoLoop): FragmentMetadata => {
  const by = 'demo'
  return {
    bpm: declared({ value: bpm, by }),
    bars: declared({ value: bars, by }),
    meter: declared({ value: commonTime, by }),
    key: declared({ value: key, by }),
    instrument: declared({ value: instrument, by }),
    genre: declared({ value: genre, by }),
    conform: 'stretch',
  }
}

// --- writing scores ------------------------------------------------------------------------------

type HitsInput = {
  readonly drum: DemoDrum
  /** One character per step, bar after bar: "x" a hit, "o" a soft one, anything else a rest. */
  readonly pattern: string
  readonly level: number
}

const hits = ({ drum, pattern, level }: HitsInput): readonly DemoSound[] =>
  Array.from(pattern).flatMap((mark, step): readonly DemoSound[] => {
    if (mark === 'x') return [{ type: 'drum', drum, step, level }]
    return mark === 'o' ? [{ type: 'drum', drum, step, level: level * 0.45 }] : []
  })

/** A note of a line: the step it starts on, how many steps it is held, its pitches (several for a chord). */
type LineNote = readonly [step: number, steps: number, ...midis: number[]]

type LineInput = { readonly timbre: DemoTimbre; readonly notes: readonly LineNote[]; readonly level: number }

const line = ({ timbre, notes, level }: LineInput): readonly DemoSound[] =>
  notes.flatMap(([step, steps, ...midis]) =>
    midis.map((midi): DemoSound => ({ type: 'tone', timbre, step, steps, midi, level })),
  )

type InBarsInput = { readonly bars: number; readonly bar: (index: number) => readonly LineNote[] }

/** The notes of every bar, each written from its own first step. */
const inBars = ({ bars, bar }: InBarsInput): readonly LineNote[] =>
  Array.from({ length: bars }, (_, index) =>
    bar(index).map(([step, steps, ...midis]): LineNote => [step + index * stepsPerBar, steps, ...midis]),
  ).flat()

// --- lo-fi: 84 BPM, A minor ------------------------------------------------------------------------

const lofi = { genre: 'lo-fi', bpm: 84, key: { tonic: 9, mode: 'minor' }, swing: 0.3 } as const

// Am9, Fmaj7, Dm7, Em7: a bar each.
const lofiChords = [
  [57, 60, 64, 67, 71],
  [53, 57, 60, 64],
  [53, 57, 60, 62],
  [52, 55, 59, 62],
] as const

const lofiRoots = [45, 41, 38, 40] as const

const chordAt = (bar: number): readonly number[] => lofiChords[bar % lofiChords.length] ?? lofiChords[0]

const rootAt = (bar: number): number => lofiRoots[bar % lofiRoots.length] ?? lofiRoots[0]

const lofiLoops: readonly DemoLoop[] = [
  {
    ...lofi,
    id: 'demo-lofi-drums-dusty',
    name: 'Dusty drums',
    tags: ['role/groove', 'mood/dusty'],
    instrument: 'drums',
    peak: 0.8,
    bars: 2,
    sounds: [
      ...hits({ drum: 'kick', pattern: 'x.....x...x.....x.....x..x......', level: 0.9 }),
      ...hits({ drum: 'snare', pattern: '....x.......x.......x.......x..o', level: 0.7 }),
      ...hits({ drum: 'hat', pattern: 'x.o.x.o.x.o.x.oox.o.x.o.x.o.x.o.', level: 0.4 }),
    ],
  },
  {
    ...lofi,
    id: 'demo-lofi-drums-lazy',
    name: 'Lazy drums',
    tags: ['role/groove', 'mood/mellow'],
    instrument: 'drums',
    peak: 0.8,
    bars: 2,
    sounds: [
      ...hits({ drum: 'kick', pattern: 'x.........x.....x........x......', level: 0.9 }),
      ...hits({ drum: 'rim', pattern: '....x.......x.......x.......x...', level: 0.6 }),
      ...hits({ drum: 'hat', pattern: '..x...x...x...x...x...x...x..ox.', level: 0.35 }),
    ],
  },
  {
    ...lofi,
    id: 'demo-lofi-bass-round',
    name: 'Round bass',
    tags: ['role/groove', 'mood/mellow'],
    instrument: 'bass',
    peak: 0.7,
    bars: 4,
    sounds: line({
      timbre: 'bass',
      level: 0.8,
      notes: inBars({
        bars: 4,
        bar: (bar) => [
          [0, 5, rootAt(bar)],
          [6, 2, rootAt(bar)],
          [10, 3, rootAt(bar) + 12],
          [14, 2, rootAt(bar) + 7],
        ],
      }),
    }),
  },
  {
    ...lofi,
    id: 'demo-lofi-bass-long',
    name: 'Long bass',
    tags: ['role/groove', 'mood/mellow'],
    instrument: 'bass',
    peak: 0.7,
    bars: 4,
    sounds: line({
      timbre: 'bass',
      level: 0.8,
      notes: inBars({
        bars: 4,
        bar: (bar) => [
          [0, 10, rootAt(bar)],
          [12, 3, rootAt(bar) + 7],
        ],
      }),
    }),
  },
  {
    ...lofi,
    id: 'demo-lofi-keys-chords',
    name: 'Electric piano chords',
    tags: ['role/harmony', 'mood/mellow'],
    instrument: 'keys',
    peak: 0.5,
    bars: 4,
    sounds: line({
      timbre: 'keys',
      level: 0.5,
      notes: inBars({
        bars: 4,
        bar: (bar) => [
          [0, 9, ...chordAt(bar)],
          [10, 5, ...chordAt(bar).slice(1)],
        ],
      }),
    }),
  },
  {
    ...lofi,
    id: 'demo-lofi-keys-broken',
    name: 'Broken chords',
    tags: ['role/harmony', 'mood/dusty'],
    instrument: 'keys',
    peak: 0.5,
    bars: 4,
    sounds: line({
      timbre: 'keys',
      level: 0.6,
      notes: inBars({
        bars: 4,
        bar: (bar) => chordAt(bar).flatMap((midi, index): readonly LineNote[] => [
          [index * 2, 6, midi],
          [8 + index * 2, 4, midi + (index % 2 === 0 ? 12 : 0)],
        ]),
      }),
    }),
  },
  {
    ...lofi,
    id: 'demo-lofi-lead-night',
    name: 'Night pluck',
    tags: ['role/melody', 'mood/dark'],
    instrument: 'lead',
    peak: 0.42,
    bars: 4,
    sounds: line({
      timbre: 'pluck',
      level: 0.55,
      notes: [
        [0, 3, 76],
        [4, 3, 79],
        [7, 7, 81],
        [16, 3, 84],
        [19, 3, 81],
        [22, 4, 79],
        [26, 5, 76],
        [34, 2, 74],
        [36, 3, 77],
        [39, 7, 81],
        [48, 3, 79],
        [51, 3, 76],
        [54, 4, 74],
        [58, 6, 71],
      ],
    }),
  },
  {
    ...lofi,
    id: 'demo-lofi-pad-warm',
    name: 'Warm pad',
    tags: ['role/harmony', 'mood/warm'],
    instrument: 'pad',
    peak: 0.3,
    bars: 4,
    sounds: line({
      timbre: 'pad',
      level: 0.4,
      notes: inBars({ bars: 4, bar: (bar) => [[0, 16, ...chordAt(bar).slice(0, 3).map((midi) => midi + 12)]] }),
    }),
  },
]

// --- house: 124 BPM, F minor -----------------------------------------------------------------------

const house = { genre: 'house', bpm: 124, key: { tonic: 5, mode: 'minor' }, swing: 0 } as const

// Fm7, Fm7, D♭maj7, E♭7: a bar each, all in F minor.
const houseChords = [
  [53, 56, 60, 63],
  [53, 56, 60, 63],
  [49, 53, 56, 60],
  [51, 55, 58, 61],
] as const

const houseChordAt = (bar: number): readonly number[] => houseChords[bar % houseChords.length] ?? houseChords[0]

const houseLoops: readonly DemoLoop[] = [
  {
    ...house,
    id: 'demo-house-drums-floor',
    name: 'Four on the floor',
    tags: ['role/groove', 'mood/driving'],
    instrument: 'drums',
    peak: 0.8,
    bars: 2,
    sounds: [
      ...hits({ drum: 'kick', pattern: 'x...x...x...x...x...x...x...x.x.', level: 0.95 }),
      ...hits({ drum: 'clap', pattern: '....x.......x.......x.......x...', level: 0.6 }),
      ...hits({ drum: 'hat', pattern: 'o.xoo.xoo.xoo.xoo.xoo.xoo.xoo.xx', level: 0.45 }),
    ],
  },
  {
    ...house,
    id: 'demo-house-bass-offbeat',
    name: 'Offbeat bass',
    tags: ['role/groove', 'mood/driving'],
    instrument: 'bass',
    peak: 0.7,
    bars: 4,
    sounds: line({
      timbre: 'bass',
      level: 0.8,
      notes: inBars({
        bars: 4,
        bar: (bar) => {
          // An octave below the chord: low, and still heard on small speakers once transposed down.
          const root = (houseChordAt(bar)[0] ?? 53) - 12
          return [
            [2, 2, root],
            [6, 2, root],
            [10, 2, root],
            [14, 1, root + 12],
            [15, 1, root + 7],
          ]
        },
      }),
    }),
  },
  {
    ...house,
    id: 'demo-house-keys-stabs',
    name: 'Chord stabs',
    tags: ['role/harmony', 'mood/bright'],
    instrument: 'keys',
    peak: 0.5,
    bars: 4,
    sounds: line({
      timbre: 'stab',
      level: 0.45,
      notes: inBars({
        bars: 4,
        bar: (bar) => [
          [0, 1, ...houseChordAt(bar)],
          [3, 2, ...houseChordAt(bar)],
          [6, 2, ...houseChordAt(bar)],
          [11, 3, ...houseChordAt(bar)],
        ],
      }),
    }),
  },
  {
    ...house,
    id: 'demo-house-lead-arp',
    name: 'Minor arpeggio',
    tags: ['role/melody', 'mood/dark'],
    instrument: 'lead',
    peak: 0.42,
    bars: 4,
    sounds: line({
      timbre: 'pluck',
      level: 0.4,
      notes: inBars({
        bars: 4,
        bar: (bar) =>
          Array.from({ length: stepsPerBar }, (_, step): LineNote => {
            const chord = houseChordAt(bar)
            const up = [0, 1, 2, 3, 2, 1][step % 6] ?? 0
            return [step, 1, (chord[up] ?? 53) + 12]
          }),
      }),
    }),
  },
]

// --- the pack ---------------------------------------------------------------------------------------

export const demoLoops: readonly DemoLoop[] = [...lofiLoops, ...houseLoops]

/** The genre the first composition is made in: the larger half of the pack. */
export const demoStartGenre: Genre = lofi.genre
