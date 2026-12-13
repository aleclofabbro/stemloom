// How numbers read in the interface: short, and in tabular figures where they line up.

import { keyName, type MusicalKey } from '../domain/key.ts'

/** 90, 89.5, 120: at most one decimal, none when whole. */
export const formatBpm = (bpm: number): string => String(Math.round(bpm * 10) / 10)

/** "10.7 s". */
export const formatSeconds = (seconds: number): string => `${(Math.round(seconds * 10) / 10).toFixed(1)} s`

/** The key a picker value names: the short name, "Am" or "F#". */
export const keyOfName = ({ name, keys }: { readonly name: string; readonly keys: readonly MusicalKey[] }) =>
  keys.find((key) => keyName(key) === name)
