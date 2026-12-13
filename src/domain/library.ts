// Finding fragments in the library: by text, genre, tempo range, key and instrument.

import { bpmValueOf } from './bpm.ts'
import type { Fragment, FragmentOrigin } from './fragment.ts'
import { genreValueOf, type Genre } from './genre.ts'
import { keyName, shareNotes, type MusicalKey } from './key.ts'

export type BpmRange = { readonly min: number; readonly max: number }

/** Every filter given must match; an absent one lets everything through. */
export type LibraryFilter = {
  /** Words that must all appear in the name, the origin, the instrument, the genre or the key. */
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
  genre === undefined || genreValueOf(fragment.metadata.genre) === genre.toLowerCase()

const matchesBpm = ({ fragment, range }: MatchInput<{ readonly range: BpmRange | undefined }>): boolean => {
  if (range === undefined) return true
  const bpm = bpmValueOf(fragment.metadata.bpm)
  return bpm !== undefined && bpm >= range.min && bpm <= range.max
}

const matchesKey = ({ fragment, key }: MatchInput<{ readonly key: MusicalKey | undefined }>): boolean => {
  if (key === undefined) return true
  const fragmentKey = fragment.metadata.key
  return fragmentKey.type === 'declared' && shareNotes({ a: fragmentKey.key, b: key })
}

const matchesInstrument = ({
  fragment,
  instrument,
}: MatchInput<{ readonly instrument: string | undefined }>): boolean =>
  instrument === undefined || fragment.metadata.instrument?.toLowerCase() === instrument.toLowerCase()

const searchableTextOf = ({ name, origin, metadata }: Fragment): string =>
  [
    name,
    originText(origin),
    metadata.instrument ?? '',
    genreValueOf(metadata.genre) ?? '',
    metadata.key.type === 'declared' ? keyName(metadata.key.key) : '',
  ]
    .join(' ')
    .toLowerCase()

const originText = (origin: FragmentOrigin): string => {
  switch (origin.type) {
    case 'imported':
      return origin.fileName
    case 'generated_loop':
      return origin.brief
    case 'generated_section':
      return origin.prompt
    case 'demo':
      return 'demo'
    case 'stem_of':
      return origin.stemName
    case 'rendered_song':
      return `rendered ${origin.renderer} ${origin.from}`
  }
}

const wordsOf = (text: string): readonly string[] =>
  text
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word !== '')
