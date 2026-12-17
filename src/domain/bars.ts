// Musical time: bars and seconds, in a meter; 4/4 unless said otherwise.

const secondsPerMinute = 60

export type Tempo = { readonly bpm: number }

/** A time signature: 4/4, 3/4, 6/8. The tempo counts quarter notes, whatever the unit. */
export type Meter = { readonly beats: number; readonly unit: MeterUnit }

export type MeterUnit = 2 | 4 | 8 | 16

/** What a fragment of unknown meter is read as, and what every section is in. */
export const commonTime: Meter = { beats: 4, unit: 4 }

/** The meters a picker offers, the usual one first. */
export const usualMeters: readonly Meter[] = [
  commonTime,
  { beats: 3, unit: 4 },
  { beats: 2, unit: 4 },
  { beats: 5, unit: 4 },
  { beats: 6, unit: 8 },
  { beats: 7, unit: 8 },
  { beats: 12, unit: 8 },
]

/** 4 in 4/4, 3 in 3/4, 3 in 6/8. */
export const quartersPerBar = ({ beats, unit }: Meter): number => (beats * 4) / unit

/** "4/4", "6/8". */
export const meterName = ({ beats, unit }: Meter): string => `${String(beats)}/${String(unit)}`

export const sameMeter = ({ a, b }: { readonly a: Meter; readonly b: Meter }): boolean =>
  a.beats === b.beats && a.unit === b.unit

export type BarsToSecondsInput = { readonly bars: number; readonly tempo: Tempo; readonly meter?: Meter | undefined }

export const barsToSeconds = ({ bars, tempo, meter = commonTime }: BarsToSecondsInput): number =>
  (bars * quartersPerBar(meter) * secondsPerMinute) / tempo.bpm

export type TempoOfBarsInput = { readonly bars: number; readonly seconds: number; readonly meter?: Meter | undefined }

/** The tempo at which the given bars last the given seconds: the inverse of barsToSeconds. */
export const tempoOfBars = ({ bars, seconds, meter = commonTime }: TempoOfBarsInput): Tempo => ({
  bpm: (bars * quartersPerBar(meter) * secondsPerMinute) / seconds,
})

export type WholeBarsInput = { readonly seconds: number; readonly tempo: Tempo; readonly meter?: Meter | undefined }

/** How many whole bars a stretch of audio lasts at a tempo, never fewer than one: a loop's own length on the grid. */
export const wholeBarsIn = ({ seconds, tempo, meter }: WholeBarsInput): number =>
  Math.max(1, Math.round(seconds / barsToSeconds({ bars: 1, tempo, meter })))
