// What the tags written inside an audio file say about it: the ACID chunk of
// a WAV (tempo, beats, meter), the ID3 frames of an MP3 (tempo, key, genre).
// Whoever wrote them meant them, so they are declared, and they come before
// the file name: a tag is written to be read, a name to be seen.

import type { Meter } from './bars.ts'
import { metadataFromFileName } from './fileName.ts'
import { fragmentBarLimits, type FragmentMetadata } from './fragment.ts'
import { namedGenre } from './genre.ts'
import type { MusicalKey } from './key.ts'
import { declaredIfAny, type Known } from './known.ts'

/** The values found in a file's tags, as they were written; any of them may be missing. */
export type FileTags = {
  readonly bpm?: number
  /** Whole bars of its meter. */
  readonly bars?: number
  readonly meter?: Meter
  readonly key?: MusicalKey
  /** The genre as written, in any case: "Hip-Hop", "lo-fi". */
  readonly genre?: string
}

export const noFileTags: FileTags = {}

export type ImportedFileInput = { readonly fileName: string; readonly tags: FileTags }

/** What an imported file declares: its tags, and its name for what they leave out. */
export const metadataOfImportedFile = ({ fileName, tags }: ImportedFileInput): FragmentMetadata => {
  const fromName = metadataFromFileName(fileName)
  const by = 'file_tags'
  return {
    ...fromName,
    bpm: firstKnown(declaredIfAny({ value: plausibleBpm(tags.bpm), by }), fromName.bpm),
    bars: firstKnown(declaredIfAny({ value: plausibleBars(tags.bars), by }), fromName.bars),
    meter: firstKnown(declaredIfAny({ value: tags.meter, by }), fromName.meter),
    key: firstKnown(declaredIfAny({ value: tags.key, by }), fromName.key),
    genre: firstKnown(declaredIfAny({ value: tags.genre === undefined ? undefined : namedGenre(tags.genre), by }), fromName.genre),
  }
}

const firstKnown = <T>(first: Known<T>, second: Known<T>): Known<T> => (first.type === 'unknown' ? second : first)

const tagBpm = { min: 20, max: 400 } as const

// A tag of 0 BPM, or of 999, says nothing.
const plausibleBpm = (bpm: number | undefined): number | undefined =>
  bpm !== undefined && Number.isFinite(bpm) && bpm >= tagBpm.min && bpm <= tagBpm.max ? bpm : undefined

const plausibleBars = (bars: number | undefined): number | undefined =>
  bars !== undefined && Number.isInteger(bars) && bars >= fragmentBarLimits.min && bars <= fragmentBarLimits.max
    ? bars
    : undefined
