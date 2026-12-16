// The library's search fields as typed, and the filter they mean. Blank or
// unreadable fields filter nothing; a single BPM bound leaves the other open;
// bounds typed the wrong way round are read the right way. The same fields
// are shared with Compose, and a saved collection fills them back in.

import { commonTime, meterName, sameMeter, type Meter } from '../../domain/bars.ts'
import type { Fragment } from '../../domain/fragment.ts'
import type { FragmentKind } from '../../domain/fragmentKind.ts'
import { allKeys, keyName } from '../../domain/key.ts'
import { valueOf } from '../../domain/known.ts'
import { noTagFilter, type BpmRange, type LibraryFilter, type TagFilter } from '../../domain/library.ts'
import type { TagName } from '../../domain/tags.ts'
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
  readonly tags: TagFilter
  /** Undefined for any meter. */
  readonly meter: Meter | undefined
  /** Undefined for any kind. */
  readonly kind: FragmentKind | undefined
}

export const emptyFilterForm: FilterForm = {
  text: '',
  genre: '',
  bpmMin: '',
  bpmMax: '',
  key: '',
  instrument: '',
  tags: noTagFilter,
  meter: undefined,
  kind: undefined,
}

export const libraryFilterOf = (form: FilterForm): LibraryFilter => {
  const bpmRange = bpmRangeOf(form)
  const key = keyOfName({ name: form.key, keys: allKeys })
  return {
    ...(form.text.trim() === '' ? {} : { text: form.text }),
    ...(form.genre === '' ? {} : { genre: form.genre }),
    ...(bpmRange === undefined ? {} : { bpmRange }),
    ...(key === undefined ? {} : { key }),
    ...(form.instrument === '' ? {} : { instrument: form.instrument }),
    ...(asksForTags(form.tags) ? { tags: form.tags } : {}),
    ...(form.meter === undefined ? {} : { meter: form.meter }),
    ...(form.kind === undefined ? {} : { kind: form.kind }),
  }
}

/** The fields that mean the filter: what a saved collection fills back in. */
export const filterFormOf = (filter: LibraryFilter): FilterForm => ({
  text: filter.text ?? '',
  genre: filter.genre ?? '',
  bpmMin: filter.bpmRange === undefined || filter.bpmRange.min <= 0 ? '' : String(filter.bpmRange.min),
  bpmMax: filter.bpmRange === undefined || !Number.isFinite(filter.bpmRange.max) ? '' : String(filter.bpmRange.max),
  key: filter.key === undefined ? '' : keyName(filter.key),
  instrument: filter.instrument ?? '',
  tags: filter.tags ?? noTagFilter,
  meter: filter.meter,
  kind: filter.kind,
})

export const isFiltering = (form: FilterForm): boolean => Object.keys(libraryFilterOf(form)).length > 0

// --- tags in the filter -----------------------------------------------------------------------

/** How a tag takes part in the filter: every fragment has it, one of these is had, or none has it. */
export type TagRule = keyof TagFilter

export const tagRules: readonly TagRule[] = ['all', 'any', 'none']

/** The rule a tag is under, if any: a tag is under one at most. */
export const ruleOfTag = ({ tags, tag }: { readonly tags: TagFilter; readonly tag: TagName }): TagRule | undefined =>
  tagRules.find((rule) => tags[rule].includes(tag))

export type WithTagRuleInput = { readonly tags: TagFilter; readonly tag: TagName; readonly rule: TagRule | undefined }

/** The tag moved under the rule, out of any other; no rule takes it out of the filter. */
export const withTagRule = ({ tags, tag, rule }: WithTagRuleInput): TagFilter => {
  const without = (rule: TagRule) => tags[rule].filter((each) => each !== tag)
  const placed = (each: TagRule) => (each === rule ? [...without(each), tag] : without(each))
  return { all: placed('all'), any: placed('any'), none: placed('none') }
}

/** The tags in the filter, each with its rule, in the order all, any, none. */
export const tagsInFilter = (tags: TagFilter): readonly { readonly tag: TagName; readonly rule: TagRule }[] =>
  tagRules.flatMap((rule) => tags[rule].map((tag) => ({ tag, rule })))

const asksForTags = (tags: TagFilter): boolean => tagRules.some((rule) => tags[rule].length > 0)

/** The meters the library holds, an unknown one read as 4/4: each once, 4/4 first. */
export const metersIn = (fragments: readonly Fragment[]): readonly Meter[] =>
  fragments
    .map(({ metadata }) => valueOf(metadata.meter) ?? commonTime)
    .reduce<readonly Meter[]>((meters, meter) => (meters.some((each) => sameMeter({ a: each, b: meter })) ? meters : [...meters, meter]), [commonTime])
    .toSorted((a, b) => (sameMeter({ a, b: commonTime }) ? -1 : sameMeter({ a: b, b: commonTime }) ? 1 : meterName(a).localeCompare(meterName(b))))

// --- said in a line --------------------------------------------------------------------------

/** The filter in words, as Compose says it: "lo-fi · #dark · 80–95 BPM". Empty when it filters nothing. */
export const filterSummaryOf = (filter: LibraryFilter): readonly string[] => [
  ...(filter.text === undefined ? [] : [`“${filter.text.trim()}”`]),
  ...(filter.genre === undefined ? [] : [filter.genre]),
  ...(filter.instrument === undefined ? [] : [filter.instrument]),
  ...(filter.tags === undefined ? [] : tagsInFilter(filter.tags).map(({ tag, rule }) => `${tagRuleMarks[rule]}#${tag}`)),
  ...(filter.bpmRange === undefined ? [] : [bpmRangeText(filter.bpmRange)]),
  ...(filter.key === undefined ? [] : [keyName(filter.key)]),
  ...(filter.meter === undefined ? [] : [meterName(filter.meter)]),
  ...(filter.kind === undefined ? [] : [kindNames[filter.kind]]),
]

/** What a tag's rule adds before it in a summary: nothing when every fragment has it. */
export const tagRuleMarks: Readonly<Record<TagRule, string>> = { all: '', any: 'any ', none: 'not ' }

export const kindNames: Readonly<Record<FragmentKind, string>> = { loop: 'loops', one_shot: 'one-shots', long: 'long' }

const bpmRangeText = ({ min, max }: BpmRange): string => {
  if (!Number.isFinite(max)) return `≥ ${String(min)} BPM`
  return min <= 0 ? `≤ ${String(max)} BPM` : `${String(min)}–${String(max)} BPM`
}

/** The instruments the library holds, for the instrument picker: each once, sorted. */
export const instrumentsIn = (fragments: readonly Fragment[]): readonly string[] =>
  [...new Set(fragments.flatMap(({ metadata }) => valueOf(metadata.instrument)?.toLowerCase() ?? []))].sort()

/** The genres the library holds, for the genre pickers: each once, sorted. */
export const genresIn = (fragments: readonly Fragment[]): readonly string[] =>
  [...new Set(fragments.flatMap(({ metadata }) => valueOf(metadata.genre) ?? []))].sort()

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
