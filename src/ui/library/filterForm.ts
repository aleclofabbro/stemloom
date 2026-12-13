// The library's search fields as typed, and the filter they mean. Blank or
// unreadable fields filter nothing; a single BPM bound leaves the other open;
// bounds typed the wrong way round are read the right way.

import type { Fragment } from '../../domain/fragment.ts'
import { genreValueOf } from '../../domain/genre.ts'
import { allKeys } from '../../domain/key.ts'
import type { BpmRange, LibraryFilter } from '../../domain/library.ts'
import { keyOfName } from '../format.ts'

export type FilterForm = {
  readonly text: string
  /** Empty for any genre. */
  readonly genre: string
  readonly bpmMin: string
  readonly bpmMax: string
  /** A short key name, "Am"; empty for any key. */
  readonly key: string
  /** Empty for any instrument. */
  readonly instrument: string
}

export const emptyFilterForm: FilterForm = { text: '', genre: '', bpmMin: '', bpmMax: '', key: '', instrument: '' }

export const libraryFilterOf = (form: FilterForm): LibraryFilter => {
  const bpmRange = bpmRangeOf(form)
  const key = keyOfName({ name: form.key, keys: allKeys })
  return {
    ...(form.text.trim() === '' ? {} : { text: form.text }),
    ...(form.genre === '' ? {} : { genre: form.genre }),
    ...(bpmRange === undefined ? {} : { bpmRange }),
    ...(key === undefined ? {} : { key }),
    ...(form.instrument === '' ? {} : { instrument: form.instrument }),
  }
}

export const isFiltering = (form: FilterForm): boolean => Object.keys(libraryFilterOf(form)).length > 0

/** The instruments the library holds, for the instrument picker: each once, sorted. */
export const instrumentsIn = (fragments: readonly Fragment[]): readonly string[] =>
  [...new Set(fragments.flatMap(({ metadata }) => metadata.instrument?.toLowerCase() ?? []))].sort()

/** The genres the library holds, for the genre pickers: each once, sorted. */
export const genresIn = (fragments: readonly Fragment[]): readonly string[] =>
  [...new Set(fragments.flatMap(({ metadata }) => genreValueOf(metadata.genre) ?? []))].sort()

const bpmRangeOf = ({ bpmMin, bpmMax }: FilterForm): BpmRange | undefined => {
  const min = positiveNumber(bpmMin)
  const max = positiveNumber(bpmMax)
  if (min === undefined && max === undefined) return undefined
  const range = { min: min ?? 0, max: max ?? Number.POSITIVE_INFINITY }
  // Typed the wrong way round: read as the range meant, not as one nothing falls in.
  return range.min <= range.max ? range : { min: range.max, max: range.min }
}

const positiveNumber = (text: string): number | undefined => {
  const value = Number(text.trim())
  return text.trim() !== '' && Number.isFinite(value) && value > 0 ? value : undefined
}
