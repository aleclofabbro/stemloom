// A fragment's metadata as the first version of the facts wrote it, read into
// today's shape. The log is never rewritten: facts saved then stay as they
// are, in the browser and in project files, and are read through here.
//
// Then, only tempo and genre said who declared them. Bars were declared with
// the tempo, so they get its source; key and instrument had none recorded.

import type { FragmentMetadata } from '../../domain/fragment.ts'
import type { Genre } from '../../domain/genre.ts'
import type { MusicalKey } from '../../domain/key.ts'
import { declared, declaredIfAny, unknown, type DeclaredBy, type Known } from '../../domain/known.ts'
import { literal, mapped, number, object, optional, string, tagged, withDefault, type Decoder } from './decode.ts'

const pitchClass = literal(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)

const musicalKey = object({ tonic: pitchClass, mode: literal('major', 'minor') })

const source = literal('brief', 'file_name', 'manual', 'demo')

type SourceV1 = 'brief' | 'file_name' | 'manual' | 'demo'

const bpmV1 = tagged({
  declared: object({ bpm: number, source }),
  estimated_from_duration: object({ bpm: number, bars: literal(1, 2, 4, 8, 16) }),
  unknown: object({}),
})

const keyV1 = tagged({ declared: object({ key: musicalKey }), unknown: object({}) })

const genreV1 = tagged({ declared: object({ genre: string, source }), unknown: object({}) })

type BpmV1 = { readonly type: 'declared'; readonly bpm: number; readonly source: SourceV1 } | { readonly type: 'estimated_from_duration'; readonly bpm: number } | { readonly type: 'unknown' }

type MetadataV1 = {
  readonly bpm: BpmV1
  readonly key: { readonly type: 'declared'; readonly key: MusicalKey } | { readonly type: 'unknown' }
  readonly bars: number | undefined
  readonly instrument: string | undefined
  readonly genre: { readonly type: 'declared'; readonly genre: Genre; readonly source: SourceV1 } | { readonly type: 'unknown' }
}

const shapeV1: Decoder<MetadataV1> = object({
  bpm: bpmV1,
  key: keyV1,
  bars: optional(number),
  instrument: optional(string),
  // Facts written before genres existed have none: unknown.
  genre: withDefault<MetadataV1['genre']>({ decode: genreV1, fallback: { type: 'unknown' } }),
})

/** Metadata in the first shape, read into today's. */
export const metadataV1: Decoder<FragmentMetadata> = mapped({ decode: shapeV1, to: (v1) => upcastMetadata(v1) })

// --- one level down ------------------------------------------------------------------------

const upcastMetadata = ({ bpm, key, bars, instrument, genre }: MetadataV1): FragmentMetadata => ({
  bpm: upcastBpm(bpm),
  bars: declaredIfAny({ value: bars, by: bpm.type === 'declared' ? byOf(bpm.source) : 'unrecorded' }),
  meter: unknown,
  key: key.type === 'declared' ? declared({ value: key.key, by: 'unrecorded' }) : unknown,
  instrument: declaredIfAny({ value: instrument, by: 'unrecorded' }),
  genre: genre.type === 'declared' ? declared({ value: genre.genre, by: byOf(genre.source) }) : unknown,
  // Then, a loop was never stretched to its bars: it keeps sounding as it did.
  conform: 'keep',
})

const upcastBpm = (bpm: BpmV1): Known<number> => {
  switch (bpm.type) {
    case 'declared':
      return declared({ value: bpm.bpm, by: byOf(bpm.source) })
    case 'estimated_from_duration':
      return { type: 'estimated', value: bpm.bpm, by: 'duration', confidence: 'low' }
    case 'unknown':
      return unknown
  }
}

// "manual" is what the user declared; the other sources kept their names.
const byOf = (source: SourceV1): DeclaredBy => (source === 'manual' ? 'user' : source)
