// Musical time: bars and seconds, in 4/4.

const beatsPerBar = 4
const secondsPerMinute = 60

export type Tempo = { readonly bpm: number }

export type BarsToSecondsInput = { readonly bars: number; readonly tempo: Tempo }

export const barsToSeconds = ({ bars, tempo }: BarsToSecondsInput): number =>
  (bars * beatsPerBar * secondsPerMinute) / tempo.bpm
