// How a grid plays: for every section and track, what the cell sounds like for
// the whole section. A section plays in its own tempo and key or in those it
// inherits, from the song or from the cell that holds its grid. A loop is
// fitted to its section: stretched to the section tempo, shifted to the
// section key, restarted every whole number of bars; a
// loop a little off its declared bars stretched to them in the same pass. A
// nested grid is planned on its own first, then fitted like any other loop.
// A cell can play its loop its own way (its tweak: more semitones, its own key,
// half or double time, a gain), and a clip in every cell (a gain, its formants kept).
// Seconds and ratios only: the audio adapter executes the plan, the cells show it.

import { barsToSeconds, tempoOfBars, wholeBarsIn } from './bars.ts'
import type { LoopTempo } from './bpm.ts'
import type { AudioId, Fragment, FragmentId } from './fragment.ts'
import {
  cellAt,
  playedOnce,
  playedSectionsOf,
  repeatOf,
  sectionSeconds,
  type Cell,
  type Grid,
  type GridWithinInput,
  type PlayedSection,
  type SectionId,
  type TempoAndKey,
  type TrackId,
} from './grid.ts'
import { pitchOf, type Pitch } from './instrument.ts'
import { keyStateOf, semitonesOf, shareNotes, transpositionFor, unknownKey, type KeyState, type Transposition } from './key.ts'
import { valueOf } from './known.ts'
import { volumeGainsOf, type TrackGains } from './mix.ts'
import { loopTempoOf, timingOf, type PlayableTiming, type UntimedReason } from './timing.ts'
import { performanceOf, speedOf, type ClipTweak, type LoopTweak, type Performance } from './tweak.ts'

// --- the plan ---------------------------------------------------------------------------------

export type { LoopTempo } from './bpm.ts'

/** One pass of a loop within its section. */
export type Repetition = { readonly startSeconds: number; readonly seconds: number }

export type LoopFit = {
  /** The tempo it is played from: a conformed loop stretched to its bars, from the one at which they last its length. */
  readonly tempo: LoopTempo
  /** Seconds of loop played per second of section: the section tempo over the loop tempo. */
  readonly rate: number
  readonly transposition: Transposition
  /** The loop restarts every this many bars of the section: its own length, in whole bars. */
  readonly periodBars: number
  readonly periodSeconds: number
  /** How much of the loop one pass plays, from its first sound: all of it, unless it overruns its bars. */
  readonly sourceSeconds: number
  /** In order; the last one stops with the section. */
  readonly repetitions: readonly Repetition[]
  /**
   * What the cell and its clip change on top of the fit: semitones more, a
   * gain, the formants kept. None when they change nothing: the loop as fitted.
   */
  readonly performance?: Performance
}

export type LoopSource =
  | { readonly type: 'fragment'; readonly fragmentId: FragmentId; readonly audioId: AudioId; readonly name: string }
  /** A nested grid, played through once: its sections in order, every track at its volume. */
  | { readonly type: 'nested'; readonly sections: GridPlan; readonly gains: TrackGains }

export type UnplayableReason =
  | { readonly type: 'fragment_missing'; readonly fragmentId: FragmentId }
  /** No length to read a tempo from. */
  | { readonly type: 'tempo_unknown' }
  /** A length no loop has, at no tempo or at the tempo its bars give it: a one-shot, a whole song. */
  | { readonly type: 'not_a_loop'; readonly seconds: number }
  /** A nested grid without a single loop to play. */
  | { readonly type: 'nested_empty' }

export type CellPlan =
  | { readonly type: 'silent' }
  | {
      readonly type: 'loop'
      readonly source: LoopSource
      readonly fit: LoopFit
      /** How its length agrees with its tempo and bars: what the cell says of it, and what decided its tempo. */
      readonly timing: PlayableTiming
    }
  | { readonly type: 'unplayable'; readonly reason: UnplayableReason }

export type TrackPlan = { readonly trackId: TrackId; readonly cell: CellPlan }

export type SectionPlan = {
  readonly sectionId: SectionId
  readonly name: string
  /** Of one pass. */
  readonly bars: number
  /** Of one pass. */
  readonly seconds: number
  /** How many passes in a row: each one sounds the same. */
  readonly repeat: number
  readonly tracks: readonly TrackPlan[]
}

/** The sections of a grid, in the order they play. */
export type GridPlan = readonly SectionPlan[]

export type PlanGridInput = GridWithinInput & { readonly library: readonly Fragment[] }

export const planGrid = ({ grid, within, library }: PlanGridInput): GridPlan =>
  playedSectionsOf({ grid, within }).map((section) => ({
    sectionId: section.id,
    name: section.name,
    bars: section.bars,
    seconds: sectionSeconds(section),
    repeat: repeatOf(section),
    tracks: grid.tracks.map(({ id }) => ({
      trackId: id,
      cell: planCell({ cell: cellAt({ section, trackId: id }), section, library }),
    })),
  }))

// --- what is played, and when --------------------------------------------------------------

export type PlayScope = { readonly type: 'song' } | { readonly type: 'section'; readonly sectionId: SectionId }

export type SectionsInScopeInput = { readonly plan: GridPlan; readonly scope: PlayScope }

/** The song plays every section as often as it repeats; a section on its own plays one pass, the one being worked on. */
export const sectionsInScope = ({ plan, scope }: SectionsInScopeInput): GridPlan =>
  scope.type === 'song'
    ? plan
    : plan.filter(({ sectionId }) => sectionId === scope.sectionId).map((section) => ({ ...section, repeat: playedOnce }))

/** One pass of a section, as it comes up while the plan plays. */
export type SectionPass = {
  readonly section: SectionPlan
  /** Which pass of its section, from 0. */
  readonly pass: number
}

/** The plan as it is heard: a pass after the other, a repeated section as many times as it repeats. */
export const passesOf = (plan: GridPlan): readonly SectionPass[] =>
  plan.flatMap((section) => Array.from({ length: section.repeat }, (_, pass) => ({ section, pass })))

export type TimelineEntry = {
  readonly sectionId: SectionId
  /** Which pass of the section, from 0, out of how many. */
  readonly pass: number
  readonly passes: number
  readonly startSeconds: number
  /** Of this pass. */
  readonly seconds: number
}

/** When each pass of each section starts, playing them one after the other. */
export const timelineOf = (plan: GridPlan): readonly TimelineEntry[] =>
  passesOf(plan).reduce<readonly TimelineEntry[]>((timeline, { section, pass }) => {
    const previous = timeline.at(-1)
    const startSeconds = previous === undefined ? 0 : previous.startSeconds + previous.seconds
    return [...timeline, { sectionId: section.sectionId, pass, passes: section.repeat, startSeconds, seconds: section.seconds }]
  }, [])

/**
 * What the plan sounds like, as text to compare: two plans that give it the
 * same play the same. Names are left out: renaming a section or a loop
 * changes nothing that is heard. So are timings: what they change is in the
 * fit, its tempo, its rate and its passes.
 */
export const soundOf = (plan: GridPlan): string =>
  JSON.stringify(plan, (key, value: unknown) => (unheardKeys.has(key) ? undefined : value))

const unheardKeys: ReadonlySet<string> = new Set(['name', 'timing'])

/** Every pass of every section. */
export const planSeconds = (plan: GridPlan): number =>
  plan.reduce((total, { seconds, repeat }) => total + seconds * repeat, 0)

export const planBars = (plan: GridPlan): number => plan.reduce((total, { bars, repeat }) => total + bars * repeat, 0)

/** True when at least one cell has a loop to play. */
export const playsAnything = (plan: GridPlan): boolean =>
  plan.some(({ tracks }) => tracks.some(({ cell }) => cell.type === 'loop'))

// --- fitting a loop to a section -------------------------------------------------------------

export type LoopToFit = {
  readonly tempo: LoopTempo
  readonly key: KeyState
  /** Drums and percussion keep their sound in any key. */
  readonly pitch: Pitch
  /** Its audible length, at its own tempo. */
  readonly seconds: number
}

/** What a loop is fitted to: the bars of its section, and the tempo and key it plays in. */
export type SectionToFit = TempoAndKey & { readonly bars: number }

export type FitLoopInput = {
  readonly loop: LoopToFit
  readonly section: SectionToFit
  /** How the cell plays it; none is as the section fits it. */
  readonly tweak?: LoopTweak | undefined
  /** How its clip plays in every cell; none for a nested grid, or a clip as it is. */
  readonly clip?: ClipTweak | undefined
}

/**
 * A 4-bar loop at 90 BPM in an 8-bar section at 120: played at 4/3 of its
 * speed, it lasts 8 s and plays twice.
 *
 * The loop restarts on a bar line, every as many bars as it is long, rounded
 * to whole bars: a loop cut a little long (an MP3 with a tail) or a little
 * short still lands on the grid. Played from its own tempo, what overruns the
 * bars is cut off, what falls short is silence; played from the tempo at which
 * its declared bars last its length (conformed and stretched), it fills them.
 *
 * At half time the loop plays at half that speed and lasts twice as many
 * bars; at double time the opposite. Kept in its own key, it is not moved to
 * the section's; the cell's semitones come on top, either way.
 */
export const fitLoop = ({ loop, section, tweak, clip }: FitLoopInput): LoopFit => {
  const speed = speedOf(tweak?.time ?? 'normal')
  const rate = (section.tempo.bpm / loop.tempo.bpm) * speed
  const periodBars = wholeBarsOf({ loop, speed })
  const periodSeconds = barsToSeconds({ bars: periodBars, tempo: section.tempo })
  const performance = performanceOf({ cell: tweak, clip })
  return {
    tempo: loop.tempo,
    rate,
    transposition:
      tweak?.pitch === 'keep'
        ? { type: 'keep_original', reason: 'kept_by_cell' }
        : transpositionFor({ loopKey: loop.key, loopPitch: loop.pitch, sectionKey: section.key }),
    periodBars,
    periodSeconds,
    sourceSeconds: Math.min(loop.seconds, periodSeconds * rate),
    repetitions: repetitionsIn({ periodBars, section }),
    ...(performance === undefined ? {} : { performance }),
  }
}

type WholeBarsOfInput = { readonly loop: LoopToFit; readonly speed: number }

// Played slower, the loop lasts longer, and more of the section's bars.
const wholeBarsOf = ({ loop: { tempo, seconds }, speed }: WholeBarsOfInput): number =>
  wholeBarsIn({ seconds: seconds / speed, tempo })

/** The whole shift a fit plays its loop at, in semitones: to the key, and the cell's on top. */
export const shiftOf = ({ transposition, performance }: Pick<LoopFit, 'transposition' | 'performance'>): number =>
  semitonesOf(transposition) + (performance?.semitones ?? 0)

/** The gain a fit plays its loop at, in decibels: its clip's and its cell's. */
export const gainDbOf = ({ performance }: Pick<LoopFit, 'performance'>): number => performance?.gainDb ?? 0

/** Whether a shift keeps the loop's formants. */
export const keepsFormants = ({ performance }: Pick<LoopFit, 'performance'>): boolean => performance?.formants ?? false

type RepetitionsInput = { readonly periodBars: number; readonly section: SectionToFit }

// Counted in bars, which are whole numbers: no rounding piles up along the section.
const repetitionsIn = ({ periodBars, section }: RepetitionsInput): readonly Repetition[] =>
  Array.from({ length: Math.ceil(section.bars / periodBars) }, (_, index) => {
    const startBars = index * periodBars
    return {
      startSeconds: barsToSeconds({ bars: startBars, tempo: section.tempo }),
      seconds: barsToSeconds({ bars: Math.min(periodBars, section.bars - startBars), tempo: section.tempo }),
    }
  })

// --- how far a fit pushes a loop ----------------------------------------------------------------

/**
 * Within these a loop still sounds like itself: stretched further, its
 * attacks smear; moved further, voices and instruments change colour. Past
 * them it still plays: the cell only says so.
 */
export const comfortableFit = { minRate: 3 / 4, maxRate: 4 / 3, maxSemitones: 5 } as const

/** What a fit pushes past the comfortable. */
export type Strain = 'stretched_far' | 'shifted_far'

// Rates read from tempos are ratios: 120 over 90 is 4/3 to the last digit, or a hair off it.
const rateTolerance = 1e-9

/**
 * What the fit pushes too far, if anything: the stretch from the loop's own
 * speed, half or double time included; the shift from its own key, the cell's
 * semitones included.
 */
export const strainsOf = (fit: LoopFit): readonly Strain[] => {
  const { minRate, maxRate, maxSemitones } = comfortableFit
  const { rate } = fit
  const stretched = rate < minRate - rateTolerance || rate > maxRate + rateTolerance
  const shifted = Math.abs(shiftOf(fit)) > maxSemitones
  return [...(stretched ? ['stretched_far' as const] : []), ...(shifted ? ['shifted_far' as const] : [])]
}

// --- one level down: the cells ---------------------------------------------------------------

type PlanCellInput = { readonly cell: Cell; readonly section: PlayedSection; readonly library: readonly Fragment[] }

const planCell = ({ cell, section, library }: PlanCellInput): CellPlan => {
  switch (cell.type) {
    case 'empty':
      return { type: 'silent' }
    case 'loop':
      return planFragmentLoop({ fragmentId: cell.fragmentId, tweak: cell.tweak, section, library })
    case 'section':
      return planNestedLoop({ grid: cell.grid, tweak: cell.tweak, section, library })
  }
}

type PlanFragmentLoopInput = {
  readonly fragmentId: FragmentId
  readonly tweak: LoopTweak | undefined
  readonly section: PlayedSection
  readonly library: readonly Fragment[]
}

const planFragmentLoop = ({ fragmentId, tweak, section, library }: PlanFragmentLoopInput): CellPlan => {
  const fragment = library.find(({ id }) => id === fragmentId)
  if (fragment === undefined) return { type: 'unplayable', reason: { type: 'fragment_missing', fragmentId } }
  const { audio, metadata, name } = fragment
  const timing = timingOf({ metadata, audibleSeconds: audio.audibleSeconds, sectionTempo: section.tempo })
  if (timing.type === 'untimed') return { type: 'unplayable', reason: untimedReason({ reason: timing.reason, seconds: audio.audibleSeconds }) }
  return {
    type: 'loop',
    source: { type: 'fragment', fragmentId, audioId: audio.id, name },
    timing,
    fit: fitLoop({
      loop: {
        tempo: loopTempoOf({ timing, metadata }),
        key: keyStateOf(metadata.key),
        pitch: pitchOf(valueOf(metadata.instrument)),
        seconds: audio.audibleSeconds,
      },
      section,
      tweak,
      clip: fragment.tweak,
    }),
  }
}

type UntimedReasonInput = { readonly reason: UntimedReason; readonly seconds: number }

// With a length to read, a loop without a timing has a length no loop has.
const untimedReason = ({ reason, seconds }: UntimedReasonInput): UnplayableReason =>
  reason === 'no_length' ? { type: 'tempo_unknown' } : { type: 'not_a_loop', seconds }

type PlanNestedLoopInput = {
  readonly grid: Grid
  readonly tweak: LoopTweak | undefined
  readonly section: PlayedSection
  readonly library: readonly Fragment[]
}

// A nested grid is a loop as long as its sections, in as many bars as they
// count: its tempo is the one at which those bars last that long, which is the
// tempo of its sections when they share one. It sits in the section that
// holds it: what it inherits, it inherits from there, and is fitted to it unchanged.
const planNestedLoop = ({ grid, tweak, section, library }: PlanNestedLoopInput): CellPlan => {
  const within = { tempo: section.tempo, key: section.key }
  const sections = planGrid({ grid, within, library })
  if (!playsAnything(sections)) return { type: 'unplayable', reason: { type: 'nested_empty' } }
  const seconds = planSeconds(sections)
  const bars = planBars(sections)
  const { bpm } = tempoOfBars({ bars, seconds })
  return {
    type: 'loop',
    source: { type: 'nested', sections, gains: volumeGainsOf(grid.tracks) },
    timing: { type: 'exact', bpm, bars },
    fit: fitLoop({
      loop: {
        tempo: { type: 'declared', bpm },
        key: sharedKeyOf(playedSectionsOf({ grid, within })),
        pitch: 'pitched',
        seconds,
      },
      section,
      tweak,
    }),
  }
}

// The key every section is in (or its relative); unknown as soon as one differs or has none.
const sharedKeyOf = (sections: readonly TempoAndKey[]): KeyState => {
  const [first] = sections
  if (first === undefined || first.key.type === 'unknown') return unknownKey
  const { key } = first.key
  const shared = sections.every((each) => each.key.type === 'declared' && shareNotes({ a: each.key.key, b: key }))
  return shared ? first.key : unknownKey
}
