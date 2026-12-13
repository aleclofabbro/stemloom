// What is known of a fragment's tempo, and how to guess it from its length when
// nobody declared it.

import { barsToSeconds, tempoOfBars, type Tempo } from './bars.ts'

/** Who declared the tempo; "demo" is a loop of the demo pack, written at that tempo. */
export type BpmSource = 'brief' | 'file_name' | 'manual' | 'demo'

export type BpmState =
  | { readonly type: 'declared'; readonly bpm: number; readonly source: BpmSource }
  | { readonly type: 'estimated_from_duration'; readonly bpm: number; readonly bars: LoopBarCount }
  | { readonly type: 'unknown' }

export const unknownBpm: BpmState = { type: 'unknown' }

export const bpmValueOf = (state: BpmState): number | undefined => (state.type === 'unknown' ? undefined : state.bpm)

// --- manual corrections ------------------------------------------------------------------

/** The usual mistake on a tempo is a factor of two: half time or double time. */
export type BpmCorrection = 'double' | 'halve'

export type CorrectBpmInput = { readonly state: BpmState; readonly correction: BpmCorrection }

/** The tempo doubled or halved by hand; an unknown tempo stays unknown. */
export const correctBpm = ({ state, correction }: CorrectBpmInput): BpmState => {
  if (state.type === 'unknown') return state
  const factor = correction === 'double' ? 2 : 0.5
  return { type: 'declared', bpm: state.bpm * factor, source: 'manual' }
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
 */
export const estimateBpmFromDuration = ({ audibleSeconds, sectionTempo }: EstimateBpmInput): BpmState => {
  if (!(Number.isFinite(audibleSeconds) && audibleSeconds > 0 && sectionTempo.bpm > 0)) return unknownBpm
  const barsRead = audibleSeconds / barsToSeconds({ bars: 1, tempo: sectionTempo })
  const bars = closestLoopBarCount(barsRead)
  return { type: 'estimated_from_duration', bpm: tempoOfBars({ bars, seconds: audibleSeconds }).bpm, bars }
}

export type LoopBpmInput = EstimateBpmInput & { readonly bpm: BpmState }

/** The tempo a loop is played from in a section: what is known of it, else the estimate. */
export const loopBpmInSection = ({ bpm, audibleSeconds, sectionTempo }: LoopBpmInput): BpmState =>
  bpm.type === 'unknown' ? estimateBpmFromDuration({ audibleSeconds, sectionTempo }) : bpm

const closestLoopBarCount = (barsRead: number): LoopBarCount =>
  loopBarCounts.reduce((closest, candidate) =>
    ratioDistance({ a: candidate, b: barsRead }) < ratioDistance({ a: closest, b: barsRead }) ? candidate : closest,
  )

const ratioDistance = ({ a, b }: { readonly a: number; readonly b: number }): number => Math.abs(Math.log2(a / b))
