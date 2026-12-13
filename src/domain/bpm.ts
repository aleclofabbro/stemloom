// What is known of a fragment's tempo, and how to guess it from its length when
// nobody declared it.

import { barsToSeconds, tempoOfBars, type Tempo } from './bars.ts'
import { failed, ok, type Result } from './result.ts'

/** Who declared the tempo; "demo" is a loop of the demo pack, written at that tempo. */
export type BpmSource = 'brief' | 'file_name' | 'manual' | 'demo'

export type BpmState =
  | { readonly type: 'declared'; readonly bpm: number; readonly source: BpmSource }
  | { readonly type: 'estimated_from_duration'; readonly bpm: number; readonly bars: LoopBarCount }
  | { readonly type: 'unknown' }

export const unknownBpm: BpmState = { type: 'unknown' }

export const bpmValueOf = (state: BpmState): number | undefined => (state.type === 'unknown' ? undefined : state.bpm)

/** The tempos a fragment, a section or a brief can have. */
export const bpmLimits = { min: 20, max: 400 } as const

export type BpmProblem = { readonly type: 'bpm_out_of_range'; readonly min: number; readonly max: number }

const isWithinLimits = (bpm: number): boolean => Number.isFinite(bpm) && bpm >= bpmLimits.min && bpm <= bpmLimits.max

const outOfRange: BpmProblem = { type: 'bpm_out_of_range', ...bpmLimits }

// --- manual corrections ------------------------------------------------------------------

/** A tempo typed by hand: within the limits, or refused. */
export const declareBpm = (bpm: number): Result<BpmState, BpmProblem> =>
  isWithinLimits(bpm) ? ok({ type: 'declared', bpm, source: 'manual' }) : failed(outOfRange)

/** The usual mistake on a tempo is a factor of two: half time or double time. */
export type BpmCorrection = 'double' | 'halve'

export type CorrectBpmInput = { readonly state: BpmState; readonly correction: BpmCorrection }

/** The tempo doubled or halved by hand; an unknown tempo stays unknown, and none goes past the limits. */
export const correctBpm = ({ state, correction }: CorrectBpmInput): Result<BpmState, BpmProblem> => {
  if (state.type === 'unknown') return ok(state)
  const factor = correction === 'double' ? 2 : 0.5
  return declareBpm(state.bpm * factor)
}

// --- estimate from the duration --------------------------------------------------------------

/** A well cut loop lasts a power of two bars. */
export const loopBarCounts = [1, 2, 4, 8, 16] as const

export type LoopBarCount = (typeof loopBarCounts)[number]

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
export const estimateBpmFromDuration = ({ audibleSeconds, sectionTempo }: EstimateBpmInput): BpmState => {
  if (!(Number.isFinite(audibleSeconds) && audibleSeconds > 0 && sectionTempo.bpm > 0)) return unknownBpm
  const barsRead = audibleSeconds / barsToSeconds({ bars: 1, tempo: sectionTempo })
  const bars = closestLoopBarCount(barsRead)
  const bpm = tempoOfBars({ bars, seconds: audibleSeconds }).bpm
  const isLoopLength = ratioDistance({ a: bars, b: barsRead }) <= halfAnOctave && isWithinLimits(bpm)
  return isLoopLength ? { type: 'estimated_from_duration', bpm, bars } : unknownBpm
}

const halfAnOctave = 0.5

export type LoopBpmInput = EstimateBpmInput & { readonly bpm: BpmState }

/** The tempo a loop is played from in a section: what is known of it, else the estimate. */
export const loopBpmInSection = ({ bpm, audibleSeconds, sectionTempo }: LoopBpmInput): BpmState =>
  bpm.type === 'unknown' ? estimateBpmFromDuration({ audibleSeconds, sectionTempo }) : bpm

const closestLoopBarCount = (barsRead: number): LoopBarCount =>
  loopBarCounts.reduce((closest, candidate) =>
    ratioDistance({ a: candidate, b: barsRead }) < ratioDistance({ a: closest, b: barsRead }) ? candidate : closest,
  )

const ratioDistance = ({ a, b }: { readonly a: number; readonly b: number }): number => Math.abs(Math.log2(a / b))
