// How a fragment's length agrees with its tempo and its bars. The three are
// tied: bars × quarter notes per bar × 60 / BPM = seconds. The length is
// measured, so two of them known fix the third; three known can disagree.
//
// Declared bars are the anchor. Declared with a tempo, the length says how far
// the two are off: within a hair, the loop is exact; a few percent long, it is
// a cut a little long or a loop a little slower than it says, and it can be
// stretched, in the same pass that fits it to its section, to last its bars
// exactly; further off, a declaration is wrong, and nothing is stretched.
//
// A few percent short is exact too. The length is measured from the first
// sound to the last: a loop whose last note dies before its last bar line
// measures short by the silence after it, and stretching it would rush every
// note. Played as cut, its end is silent, as it was in the file.
//
// Bars alone give the tempo; a tempo alone gives the bars, rounded; neither,
// and the section the loop plays in has to guess.

import { barsToSeconds, commonTime, tempoOfBars, type Meter, type Tempo } from './bars.ts'
import { bpmLimits, estimateBpmFromDuration, type LoopBarCount, type LoopTempo } from './bpm.ts'
import type { Conform, FragmentMetadata } from './fragment.ts'
import { valueOf } from './known.ts'

/** How far the length may be off its bars: as a share of what they last. */
export const timingTolerances = {
  /** Within this longer, the loop lasts its bars: padding and edges, nothing to correct. */
  exact: 0.01,
  /**
   * Within this longer, a cut a little long: it can be stretched to its bars.
   * Within this shorter, its end was silence, measured out: exact. Past it, a
   * declaration is wrong.
   */
  conformable: 0.12,
} as const

export type Timing =
  /** It lasts its bars at its tempo. */
  | { readonly type: 'exact'; readonly bpm: number; readonly bars: number }
  /**
   * Its declared bars at its declared tempo last a little less than it does:
   * `ratio` is its length over theirs. Stretched by it, or kept as cut.
   */
  | { readonly type: 'conformed'; readonly bpm: number; readonly bars: number; readonly ratio: number; readonly conform: Conform }
  /**
   * Its length is not its bars at its tempo, and nothing stretches it: too far
   * off its declared bars, or no bars declared to stretch it to. `barsRead`:
   * the bars it lasts at its tempo.
   */
  | { readonly type: 'loose'; readonly bpm: number; readonly bars: number; readonly barsRead: number }
  /** Neither tempo nor bars known: read from its length in the section it plays in. */
  | { readonly type: 'guessed'; readonly bpm: number; readonly bars: LoopBarCount }
  | { readonly type: 'untimed'; readonly reason: UntimedReason }

export type UntimedReason =
  /** Too short for a bar at any tempo a loop has. */
  | 'one_shot'
  /** Too long for the bars a loop has: a whole song. */
  | 'too_long'
  /** No length to read. */
  | 'no_length'

/** A timing a loop can be played with. */
export type PlayableTiming = Exclude<Timing, { readonly type: 'untimed' }>

/** A timing the fragment has by itself, whatever section it plays in. */
type AnchoredTiming = Exclude<Timing, { readonly type: 'guessed' }>

/** What a fragment says of its timing by itself, before any section: a guess needs one. */
export type OwnTiming = AnchoredTiming | { readonly type: 'unanchored' }

type MetadataAndLength = { readonly metadata: FragmentMetadata; readonly audibleSeconds: number }

export type TimingInput = MetadataAndLength & {
  /** The tempo of the section it plays in: what a guess reads its length at. */
  readonly sectionTempo: Tempo
}

/**
 * 10.67 s declared as 4 bars at 90 BPM is exact, and so at 85 BPM, where it
 * is 5.5 % short of them; at 95 BPM it is 5.6 % long, conformed; at 120 BPM,
 * 33 % long, loose. As 4 bars and nothing else, it is exact at 89.97 BPM.
 */
export const timingOf = ({ metadata, audibleSeconds, sectionTempo }: TimingInput): Timing => {
  const own = ownTimingOf({ metadata, audibleSeconds })
  return own.type === 'unanchored' ? guessedTiming({ audibleSeconds, sectionTempo }) : own
}

/** The timing a fragment has whatever section it plays in: all of it, but a guess. */
export const ownTimingOf = ({ metadata, audibleSeconds }: MetadataAndLength): OwnTiming => {
  if (!(Number.isFinite(audibleSeconds) && audibleSeconds > 0)) return untimed('no_length')
  const meter = valueOf(metadata.meter) ?? commonTime
  const anchor = anchorOf(metadata)
  switch (anchor.type) {
    case 'tempo_and_bars':
      return timingOfBoth({ ...anchor, meter, audibleSeconds, conform: metadata.conform })
    case 'bars':
      return timingOfBars({ bars: anchor.bars, meter, audibleSeconds })
    case 'tempo':
      return timingOfTempo({ bpm: anchor.bpm, meter, audibleSeconds })
    case 'none':
      return { type: 'unanchored' }
  }
}

/**
 * The tempo a loop is played from, and how it is known: a conformed loop
 * stretched to its bars plays from the tempo at which they last its length.
 */
export const loopTempoOf = ({ timing, metadata }: { readonly timing: PlayableTiming; readonly metadata: FragmentMetadata }): LoopTempo => {
  switch (timing.type) {
    case 'guessed':
      return { type: 'estimated_from_duration', bpm: timing.bpm, bars: timing.bars }
    case 'conformed':
      return { type: 'declared', bpm: timing.conform === 'stretch' ? timing.bpm / timing.ratio : timing.bpm }
    case 'exact':
    case 'loose': {
      const { bpm } = metadata
      // An estimated tempo is the one played only when no bars were declared to give another.
      return anchorOf(metadata).type === 'tempo' && bpm.type === 'estimated'
        ? { type: 'estimated', bpm: timing.bpm, by: bpm.by }
        : { type: 'declared', bpm: timing.bpm }
    }
  }
}

/** How far a timing is off its bars, as a share: +0.05 is 5 % long. Zero when it lasts them, or has none declared to be off. */
export const offsetOf = (timing: Timing): number => {
  switch (timing.type) {
    case 'conformed':
      return timing.ratio - 1
    case 'loose':
      return timing.barsRead / timing.bars - 1
    case 'exact':
    case 'guessed':
    case 'untimed':
      return 0
  }
}

// --- one level down ------------------------------------------------------------------------

/**
 * What a fragment's timing rests on. Declared bars are the anchor; a tempo
 * declared with them is checked against them, an estimated one gives way.
 */
type Anchor =
  | { readonly type: 'tempo_and_bars'; readonly bpm: number; readonly bars: number }
  | { readonly type: 'bars'; readonly bars: number }
  | { readonly type: 'tempo'; readonly bpm: number }
  | { readonly type: 'none' }

const anchorOf = ({ bpm, bars }: FragmentMetadata): Anchor => {
  const tempo = valueOf(bpm)
  const usableTempo = tempo !== undefined && tempo > 0 ? tempo : undefined
  const declaredBars = bars.type === 'declared' && bars.value > 0 ? bars.value : undefined
  if (declaredBars === undefined) return usableTempo === undefined ? { type: 'none' } : { type: 'tempo', bpm: usableTempo }
  return bpm.type === 'declared' && usableTempo !== undefined
    ? { type: 'tempo_and_bars', bpm: usableTempo, bars: declaredBars }
    : { type: 'bars', bars: declaredBars }
}

type InMeter = { readonly meter: Meter; readonly audibleSeconds: number }

type BothInput = InMeter & { readonly bpm: number; readonly bars: number; readonly conform: Conform }

const timingOfBoth = ({ bpm, bars, meter, audibleSeconds, conform }: BothInput): AnchoredTiming => {
  const ratio = audibleSeconds / barsToSeconds({ bars, tempo: { bpm }, meter })
  if (lastsItsBars(ratio)) return { type: 'exact', bpm, bars }
  if (ratio > 1 && ratio <= 1 + timingTolerances.conformable) return { type: 'conformed', bpm, bars, ratio, conform }
  return { type: 'loose', bpm, bars, barsRead: barsReadAt({ bpm, meter, audibleSeconds }) }
}

// Bars alone: the tempo at which they last its length, always exact.
const timingOfBars = ({ bars, meter, audibleSeconds }: InMeter & { readonly bars: number }): AnchoredTiming => {
  const { bpm } = tempoOfBars({ bars, seconds: audibleSeconds, meter })
  if (bpm > bpmLimits.max) return untimed('one_shot')
  if (bpm < bpmLimits.min) return untimed('too_long')
  return { type: 'exact', bpm, bars }
}

// A tempo alone: the bars it lasts, rounded; off by more than a hair, nothing to stretch them to.
const timingOfTempo = ({ bpm, meter, audibleSeconds }: InMeter & { readonly bpm: number }): AnchoredTiming => {
  const barsRead = barsReadAt({ bpm, meter, audibleSeconds })
  const bars = Math.max(1, Math.round(barsRead))
  return lastsItsBars(barsRead / bars) ? { type: 'exact', bpm, bars } : { type: 'loose', bpm, bars, barsRead }
}

// A hair longer, or short by what may be silence after its last sound.
const lastsItsBars = (ratio: number): boolean =>
  ratio >= 1 - timingTolerances.conformable && ratio <= 1 + timingTolerances.exact

const barsReadAt = ({ bpm, meter, audibleSeconds }: InMeter & { readonly bpm: number }): number =>
  audibleSeconds / barsToSeconds({ bars: 1, tempo: { bpm }, meter })

const guessedTiming = ({ audibleSeconds, sectionTempo }: { readonly audibleSeconds: number; readonly sectionTempo: Tempo }): Timing => {
  const estimate = estimateBpmFromDuration({ audibleSeconds, sectionTempo })
  if (estimate !== undefined) return { type: 'guessed', ...estimate }
  // Not a loop's length: shorter than a bar at the section tempo, or longer.
  return untimed(audibleSeconds < barsToSeconds({ bars: 1, tempo: sectionTempo }) ? 'one_shot' : 'too_long')
}

const untimed = (reason: UntimedReason): AnchoredTiming => ({ type: 'untimed', reason })
