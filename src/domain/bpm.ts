// What is known of a fragment's tempo, how it is corrected by hand, and how
// to guess it from its length when nobody declared it.

import { barsToSeconds, tempoOfBars, type Tempo } from './bars.ts'
import { declared, type EstimatedBy, type Known } from './known.ts'
import { failed, ok, type Result } from './result.ts'

/** The tempos a fragment, a section or a brief can have. */
export const bpmLimits = { min: 20, max: 400 } as const

export type BpmProblem = { readonly type: 'bpm_out_of_range'; readonly min: number; readonly max: number }

const isWithinLimits = (bpm: number): boolean => Number.isFinite(bpm) && bpm >= bpmLimits.min && bpm <= bpmLimits.max

const outOfRange: BpmProblem = { type: 'bpm_out_of_range', ...bpmLimits }

// --- manual corrections ------------------------------------------------------------------

/** A tempo typed by hand: within the limits, or refused. */
export const declareBpm = (bpm: number): Result<Known<number>, BpmProblem> =>
  isWithinLimits(bpm) ? ok(declared({ value: bpm, by: 'user' })) : failed(outOfRange)

/** The usual mistake on a tempo is a factor of two: half time or double time. */
export type BpmCorrection = 'double' | 'halve'

export type CorrectBpmInput = { readonly bpm: Known<number>; readonly correction: BpmCorrection }

/** The tempo doubled or halved by hand; an unknown tempo stays unknown, and none goes past the limits. */
export const correctBpm = ({ bpm, correction }: CorrectBpmInput): Result<Known<number>, BpmProblem> => {
  if (bpm.type === 'unknown') return ok(bpm)
  const factor = correction === 'double' ? 2 : 0.5
  return declareBpm(bpm.value * factor)
}

// --- estimate from the duration --------------------------------------------------------------

/** A well cut loop lasts a power of two bars. */
export const loopBarCounts = [1, 2, 4, 8, 16] as const

export type LoopBarCount = (typeof loopBarCounts)[number]

/** A tempo read from a loop's length: as many bars of the section as it lasts. */
export type DurationEstimate = { readonly bpm: number; readonly bars: LoopBarCount }

export type EstimateBpmInput = {
  /** Duration with the silence at the edges already trimmed. */
  readonly audibleSeconds: number
  /** The tempo of the section the loop plays in: it decides how many bars the loop is read as. */
  readonly sectionTempo: Tempo
}

/**
 * Assuming a well cut loop in 4/4: its bars are the power of two closest to its
 * length read at the section tempo, and its tempo is the one at which those
 * bars last exactly that long. 10.67 s at 90 BPM reads as 4.0 bars: 4 bars at
 * 89.97 BPM. Closeness is measured in ratio, not in difference: 3 bars read is
 * nearer to 4 than to 2.
 *
 * A length more than half an octave away from every bar count is not a loop's:
 * a one-shot of 0.2 s, a whole song. Its tempo stays unknown rather than read
 * as 960 BPM.
 */
export const estimateBpmFromDuration = ({ audibleSeconds, sectionTempo }: EstimateBpmInput): DurationEstimate | undefined => {
  if (!(Number.isFinite(audibleSeconds) && audibleSeconds > 0 && sectionTempo.bpm > 0)) return undefined
  const barsRead = audibleSeconds / barsToSeconds({ bars: 1, tempo: sectionTempo })
  const bars = closestLoopBarCount(barsRead)
  const bpm = tempoOfBars({ bars, seconds: audibleSeconds }).bpm
  const isLoopLength = ratioDistance({ a: bars, b: barsRead }) <= halfAnOctave && isWithinLimits(bpm)
  return isLoopLength ? { bpm, bars } : undefined
}

const halfAnOctave = 0.5

/** The tempo a loop is played from. An estimate is worth a flag on the cell. */
export type LoopTempo =
  | { readonly type: 'declared'; readonly bpm: number }
  /** Estimated before it came into the library, by what made it or read it. */
  | { readonly type: 'estimated'; readonly bpm: number; readonly by: EstimatedBy }
  /** Guessed from its length in this section: another section may read it as other bars. */
  | ({ readonly type: 'estimated_from_duration' } & DurationEstimate)

export type LoopTempoInput = EstimateBpmInput & { readonly bpm: Known<number> }

/** The tempo a loop is played from in a section: what is known of it, else the estimate from its length. */
export const loopTempoInSection = ({ bpm, audibleSeconds, sectionTempo }: LoopTempoInput): LoopTempo | undefined => {
  switch (bpm.type) {
    case 'declared':
      return bpm.value > 0 ? { type: 'declared', bpm: bpm.value } : undefined
    case 'estimated':
      return bpm.value > 0 ? { type: 'estimated', bpm: bpm.value, by: bpm.by } : undefined
    case 'unknown': {
      const estimate = estimateBpmFromDuration({ audibleSeconds, sectionTempo })
      return estimate === undefined ? undefined : { type: 'estimated_from_duration', ...estimate }
    }
  }
}

const closestLoopBarCount = (barsRead: number): LoopBarCount =>
  loopBarCounts.reduce((closest, candidate) =>
    ratioDistance({ a: candidate, b: barsRead }) < ratioDistance({ a: closest, b: barsRead }) ? candidate : closest,
  )

const ratioDistance = ({ a, b }: { readonly a: number; readonly b: number }): number => Math.abs(Math.log2(a / b))
