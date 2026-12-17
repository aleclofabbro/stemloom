// How numbers read in the interface: short, and in tabular figures where they line up.

import { keyName, type MusicalKey } from '../domain/key.ts'

/** 90, 89.5, 120: at most one decimal, none when whole. */
export const formatBpm = (bpm: number): string => String(Math.round(bpm * 10) / 10)

/** "10.7 s". */
export const formatSeconds = (seconds: number): string => `${(Math.round(seconds * 10) / 10).toFixed(1)} s`

/** "0:16", "2:05": a length in minutes and seconds. */
export const formatClock = (seconds: number): string => {
  const whole = Math.round(seconds)
  return `${String(Math.floor(whole / 60))}:${String(whole % 60).padStart(2, '0')}`
}

/** "×1.33": how much faster (or slower) a loop plays in its section. */
export const formatRate = (rate: number): string => `×${rate.toFixed(2)}`

/** "+5%", "−6%": how far a length is off another, with a true minus sign. */
export const formatOffset = (offset: number): string => {
  const percent = Math.round(offset * 100)
  return `${percent < 0 ? '−' : '+'}${String(Math.abs(percent))}%`
}

/** "+3 st", "−2 st": a shift in semitones, with a true minus sign. */
export const formatSemitones = (semitones: number): string =>
  `${semitones < 0 ? '−' : '+'}${String(Math.abs(semitones))} st`

/** "+3 dB", "−1.5 dB". */
export const formatGain = (gainDb: number): string => `${gainDb < 0 ? '−' : '+'}${String(Math.abs(Math.round(gainDb * 10) / 10))} dB`

/** The key a picker value names: the short name, "Am" or "F#". */
export const keyOfName = ({ name, keys }: { readonly name: string; readonly keys: readonly MusicalKey[] }) =>
  keys.find((key) => keyName(key) === name)
