// Musical time: bars and seconds, in 4/4.

const beatsPerBar = 4
const secondsPerMinute = 60

export type Tempo = { readonly bpm: number }

export type BarsToSecondsInput = { readonly bars: number; readonly tempo: Tempo }

export const barsToSeconds = ({ bars, tempo }: BarsToSecondsInput): number =>
  (bars * beatsPerBar * secondsPerMinute) / tempo.bpm

export type TempoOfBarsInput = { readonly bars: number; readonly seconds: number }

/** The tempo at which the given bars last the given seconds: the inverse of barsToSeconds. */
export const tempoOfBars = ({ bars, seconds }: TempoOfBarsInput): Tempo => ({
  bpm: (bars * beatsPerBar * secondsPerMinute) / seconds,
})

export type WholeBarsInput = { readonly seconds: number; readonly tempo: Tempo }

/** How many whole bars a stretch of audio lasts at a tempo, never fewer than one: a loop's own length on the grid. */
export const wholeBarsIn = ({ seconds, tempo }: WholeBarsInput): number =>
  Math.max(1, Math.round(seconds / barsToSeconds({ bars: 1, tempo })))
