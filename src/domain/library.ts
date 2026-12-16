// Finding fragments in the library: by text, genre, tempo range, key and instrument.

import { meterName } from './bars.ts'
import { barsOfFragment, type Fragment, type FragmentOrigin } from './fragment.ts'
import type { Genre } from './genre.ts'
import { keyName, shareNotes, type MusicalKey } from './key.ts'
import { valueOf } from './known.ts'

export type BpmRange = { readonly min: number; readonly max: number }

/** Every filter given must match; an absent one lets everything through. */
export type LibraryFilter = {
  /**
   * Words that must all appear among those a fragment's row shows: name, origin
   * badge, genre, instrument, key, tempo, bars, meter and tags; and in where it came from
   * (file name, brief, stem).
   */
  readonly text?: string
  /** A fragment of unknown genre is left out. */
  readonly genre?: Genre
  /** A fragment of unknown tempo is left out. */
  readonly bpmRange?: BpmRange
  /** Fragments in this key or in its relative: they play in it without changing their notes. */
  readonly key?: MusicalKey
  readonly instrument?: string
}

export type SearchLibraryInput = { readonly fragments: readonly Fragment[]; readonly filter: LibraryFilter }

export const searchLibrary = ({ fragments, filter }: SearchLibraryInput): readonly Fragment[] =>
  fragments.filter(
    (fragment) =>
      matchesText({ fragment, text: filter.text }) &&
      matchesGenre({ fragment, genre: filter.genre }) &&
      matchesBpm({ fragment, range: filter.bpmRange }) &&
      matchesKey({ fragment, key: filter.key }) &&
      matchesInstrument({ fragment, instrument: filter.instrument }),
  )

type MatchInput<F> = { readonly fragment: Fragment } & F

const matchesText = ({ fragment, text = '' }: MatchInput<{ readonly text: string | undefined }>): boolean => {
  const haystack = searchableTextOf(fragment)
  return wordsOf(text).every((word) => haystack.includes(word))
}

const matchesGenre = ({ fragment, genre }: MatchInput<{ readonly genre: Genre | undefined }>): boolean =>
  genre === undefined || valueOf(fragment.metadata.genre) === genre.toLowerCase()

const matchesBpm = ({ fragment, range }: MatchInput<{ readonly range: BpmRange | undefined }>): boolean => {
  if (range === undefined) return true
  const bpm = valueOf(fragment.metadata.bpm)
  return bpm !== undefined && bpm >= range.min && bpm <= range.max
}

const matchesKey = ({ fragment, key }: MatchInput<{ readonly key: MusicalKey | undefined }>): boolean => {
  if (key === undefined) return true
  const fragmentKey = valueOf(fragment.metadata.key)
  return fragmentKey !== undefined && shareNotes({ a: fragmentKey, b: key })
}

const matchesInstrument = ({
  fragment,
  instrument,
}: MatchInput<{ readonly instrument: string | undefined }>): boolean =>
  instrument === undefined || valueOf(fragment.metadata.instrument)?.toLowerCase() === instrument.toLowerCase()

const searchableTextOf = (fragment: Fragment): string => {
  const { name, origin, metadata } = fragment
  const bpm = valueOf(metadata.bpm)
  const bars = barsOfFragment(fragment)
  const key = valueOf(metadata.key)
  const meter = valueOf(metadata.meter)
  return [
    name,
    originBadgeWords[origin.type],
    originText(origin),
    valueOf(metadata.instrument) ?? '',
    valueOf(metadata.genre) ?? '',
    key === undefined ? '' : keyName(key),
    bpm === undefined ? '' : `${String(Math.round(bpm * 10) / 10)} bpm`,
    bars === undefined ? '' : `${String(bars)} ${bars === 1 ? 'bar' : 'bars'}`,
    meter === undefined ? '' : meterName(meter),
    ...fragment.tags,
  ]
    .join(' ')
    .toLowerCase()
}

/** The word on the origin badge of the row, and the words for what it is. */
const originBadgeWords: Readonly<Record<FragmentOrigin['type'], string>> = {
  imported: 'imported',
  generated_loop: 'loop generated',
  generated_section: 'section generated',
  demo: 'demo',
  stem_of: 'stem',
  rendered_song: 'render rendered',
}

const originText = (origin: FragmentOrigin): string => {
  switch (origin.type) {
    case 'imported':
      return origin.fileName
    case 'generated_loop':
      return origin.brief
    case 'generated_section':
      return origin.prompt
    case 'demo':
      return ''
    case 'stem_of':
      return origin.stemName
    case 'rendered_song':
      return `${origin.renderer} ${origin.from}`
  }
}

const wordsOf = (text: string): readonly string[] =>
  text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '')

// --- the same file, twice ------------------------------------------------------------------

export type ImportedTwinInput = {
  readonly library: readonly Fragment[]
  readonly fileName: string
  /** The audible length of the file being imported. */
  readonly audibleSeconds: number
}

// A millisecond: decoders agree within that on the same file.
const sameLengthTolerance = 0.001

/** A fragment already imported from a file of that name and length: the same file, brought in again. */
export const importedTwin = ({ library, fileName, audibleSeconds }: ImportedTwinInput): Fragment | undefined =>
  library.find(
    ({ origin, audio }) =>
      origin.type === 'imported' &&
      origin.fileName === fileName &&
      Math.abs(audio.audibleSeconds - audibleSeconds) < sameLengthTolerance,
  )
