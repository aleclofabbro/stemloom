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
