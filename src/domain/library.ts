// Finding fragments in the library: by text, genre, tempo range, key,
// instrument, tags, meter and kind. One filter for the library and for
// Compose: what the library shows is what a song is composed from.

import { commonTime, meterName, sameMeter, type Meter } from './bars.ts'
import { barsOfFragment, type Fragment, type FragmentOrigin } from './fragment.ts'
import { kindOf, type FragmentKind } from './fragmentKind.ts'
import type { Genre } from './genre.ts'
import { keyName, shareNotes, type MusicalKey } from './key.ts'
import { valueOf } from './known.ts'
import type { TagName } from './tags.ts'

export type BpmRange = { readonly min: number; readonly max: number }

/** Tags a fragment must all have, of which it must have one, and which it must not have; an empty list asks nothing. */
export type TagFilter = {
  readonly all: readonly TagName[]
  readonly any: readonly TagName[]
  readonly none: readonly TagName[]
}

export const noTagFilter: TagFilter = { all: [], any: [], none: [] }

/** Every filter given must match; an absent one lets everything through. */
export type LibraryFilter = {
  /**
   * Words that must all appear among those a fragment's row shows: name, origin
   * badge, genre, instrument, key, tempo, bars, meter and tags; and in where it came from
   * (file name, brief, stem) and what the generator said of it (title, description).
   */
  readonly text?: string
  /** A fragment of unknown genre is left out. */
  readonly genre?: Genre
  /** A fragment of unknown tempo is left out. */
  readonly bpmRange?: BpmRange
  /** Fragments in this key or in its relative: they play in it without changing their notes. */
  readonly key?: MusicalKey
  readonly instrument?: string
  readonly tags?: TagFilter
  /** A fragment of unknown meter is read as 4/4. */
  readonly meter?: Meter
  /** Loop, one-shot or long: read from its length and timing, see `kindOf`. */
  readonly kind?: FragmentKind
}

/** The filter that lets everything through. */
export const noFilter: LibraryFilter = {}

export type TagRenamedInFilterInput = { readonly filter: LibraryFilter; readonly from: TagName; readonly to: TagName }

/**
 * The filter asking for the new name where it asked for the old one, each tag
 * once under each rule. The same filter, unchanged, when it does not name the old tag.
 */
export const tagRenamedInFilter = ({ filter, from, to }: TagRenamedInFilterInput): LibraryFilter => {
  const { tags } = filter
  if (tags === undefined || ![tags.all, tags.any, tags.none].some((rule) => rule.includes(from))) return filter
  const renamed = (rule: readonly TagName[]) => [...new Set(rule.map((tag) => (tag === from ? to : tag)))]
  return { ...filter, tags: { all: renamed(tags.all), any: renamed(tags.any), none: renamed(tags.none) } }
}

export type SearchLibraryInput = { readonly fragments: readonly Fragment[]; readonly filter: LibraryFilter }

export const searchLibrary = ({ fragments, filter }: SearchLibraryInput): readonly Fragment[] =>
  fragments.filter(
    (fragment) =>
      matchesText({ fragment, text: filter.text }) &&
      matchesGenre({ fragment, genre: filter.genre }) &&
      matchesBpm({ fragment, range: filter.bpmRange }) &&
      matchesKey({ fragment, key: filter.key }) &&
      matchesInstrument({ fragment, instrument: filter.instrument }) &&
      matchesTags({ fragment, tags: filter.tags }) &&
      matchesMeter({ fragment, meter: filter.meter }) &&
      matchesKind({ fragment, kind: filter.kind }),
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

const matchesTags = ({ fragment, tags }: MatchInput<{ readonly tags: TagFilter | undefined }>): boolean => {
  if (tags === undefined) return true
  const has = (tag: TagName) => fragment.tags.includes(tag)
  return tags.all.every(has) && (tags.any.length === 0 || tags.any.some(has)) && !tags.none.some(has)
}

const matchesMeter = ({ fragment, meter }: MatchInput<{ readonly meter: Meter | undefined }>): boolean =>
  meter === undefined || sameMeter({ a: valueOf(fragment.metadata.meter) ?? commonTime, b: meter })

const matchesKind = ({ fragment, kind }: MatchInput<{ readonly kind: FragmentKind | undefined }>): boolean =>
  kind === undefined || kindOf(fragment) === kind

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
    fragment.generatorDescription?.title ?? '',
    fragment.generatorDescription?.description ?? '',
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
