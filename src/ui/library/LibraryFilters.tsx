// The search box, first and wide: every word a row shows can be typed in it.
// Under it, genre, instrument, tempo, key, meter and kind, then the tags: each
// one picked is had by every row shown, by one of them, or by none; beside
// the search, how many rows show. The same filter is the one Compose uses.

import { meterName, sameMeter, type Meter } from '../../domain/bars.ts'
import { fragmentKinds, type FragmentKind } from '../../domain/fragmentKind.ts'
import { keyName, unknownKey } from '../../domain/key.ts'
import type { TagColors, TagName } from '../../domain/tags.ts'
import {
  emptyFilterForm,
  isFiltering,
  libraryFilterOf,
  ruleOfTag,
  tagRules,
  tagsInFilter,
  withTagRule,
  type FilterForm,
  type TagRule,
} from './filterForm.ts'
import { KeyPicker } from './KeyPicker.tsx'
import { TagChip } from './TagControls.tsx'

type LibraryFiltersProps = {
  readonly form: FilterForm
  readonly genres: readonly string[]
  readonly instruments: readonly string[]
  readonly meters: readonly Meter[]
  /** Every tag of the library, and the colours picked for them. */
  readonly tags: readonly TagName[]
  readonly tagColors: TagColors
  /** Rows in view, out of how many. */
  readonly shown: number
  readonly total: number
  readonly onChange: (form: FilterForm) => void
}

export const LibraryFilters = ({ form, genres, instruments, meters, tags, tagColors, shown, total, onChange }: LibraryFiltersProps) => {
  const key = libraryFilterOf(form).key
  const filtering = isFiltering(form)
  return (
    <div class="filters">
      <div class="filters__search-row">
        <span class="filters__search-box">
          <span class="filters__search-icon" aria-hidden="true" />
          <input
            class="input filters__search"
            type="search"
            placeholder="Search: name, Imported, drums, Am, 90 bpm…"
            aria-label="Search the library: every word a row shows"
            value={form.text}
            onInput={(event) => {
              onChange({ ...form, text: event.currentTarget.value })
            }}
          />
        </span>
        {filtering ? (
          <>
            <span class="meta numeric filters__count" aria-live="polite">
              {shown} of {total}
            </span>
            <button
              type="button"
              class="button button--small filters__clear"
              onClick={() => {
                onChange(emptyFilterForm)
              }}
            >
              Clear
            </button>
          </>
        ) : null}
      </div>
      <div class="filters__row filters__row--tags">
        <select
          class="input input--small"
          aria-label="Genre"
          value={form.genre}
          onChange={(event) => {
            onChange({ ...form, genre: event.currentTarget.value })
          }}
        >
          <option value="">Any genre</option>
          {genres.map((genre) => (
            <option key={genre} value={genre}>
              {genre}
            </option>
          ))}
        </select>
        <select
          class="input input--small"
          aria-label="Instrument"
          value={form.instrument}
          onChange={(event) => {
            onChange({ ...form, instrument: event.currentTarget.value })
          }}
        >
          <option value="">Any instrument</option>
          {instruments.map((instrument) => (
            <option key={instrument} value={instrument}>
              {instrument}
            </option>
          ))}
        </select>
      </div>
      <div class="filters__row">
        <span class="filters__bpm">
          <input
            class="input input--small input--bpm numeric"
            type="number"
            min="0"
            placeholder="min"
            aria-label="Lowest BPM"
            value={form.bpmMin}
            onInput={(event) => {
              onChange({ ...form, bpmMin: event.currentTarget.value })
            }}
          />
          <span class="filters__dash">–</span>
          <input
            class="input input--small input--bpm numeric"
            type="number"
            min="0"
            placeholder="max"
            aria-label="Highest BPM"
            value={form.bpmMax}
            onInput={(event) => {
              onChange({ ...form, bpmMax: event.currentTarget.value })
            }}
          />
          <span class="filters__unit">BPM</span>
        </span>
        <KeyPicker
          value={key === undefined ? unknownKey : { type: 'declared', key }}
          label="Key, or its relative"
          noneText="Any key"
          size="small"
          onChange={(picked) => {
            onChange({ ...form, key: picked.type === 'declared' ? keyName(picked.key) : '' })
          }}
        />
      </div>
      <div class="filters__row filters__row--tags">
        <select
          class="input input--small"
          aria-label="Meter"
          value={form.meter === undefined ? '' : meterName(form.meter)}
          onChange={(event) => {
            const name = event.currentTarget.value
            onChange({ ...form, meter: meters.find((meter) => meterName(meter) === name) })
          }}
        >
          <option value="">Any meter</option>
          {meters.map((meter) => (
            <option key={meterName(meter)} value={meterName(meter)}>
              {meterName(meter)}
            </option>
          ))}
          {/* A meter of a saved collection the library no longer holds: still said. */}
          {form.meter !== undefined && !meters.some((meter) => form.meter !== undefined && sameMeter({ a: meter, b: form.meter })) ? (
            <option value={meterName(form.meter)}>{meterName(form.meter)}</option>
          ) : null}
        </select>
        <select
          class="input input--small"
          aria-label="Kind: loops, one-shots or long fragments"
          value={form.kind ?? ''}
          onChange={(event) => {
            const value = event.currentTarget.value
            onChange({ ...form, kind: fragmentKinds.find((kind) => kind === value) })
          }}
        >
          <option value="">Any kind</option>
          {fragmentKinds.map((kind) => (
            <option key={kind} value={kind}>
              {kindTitles[kind]}
            </option>
          ))}
        </select>
      </div>
      {tags.length === 0 ? null : <TagFilterField form={form} tags={tags} tagColors={tagColors} onChange={onChange} />}
    </div>
  )
}

const kindTitles: Readonly<Record<FragmentKind, string>> = {
  loop: 'Loops',
  one_shot: 'One-shots',
  long: 'Long: sections, songs',
}

// --- tags ------------------------------------------------------------------------------------------

type TagFilterFieldProps = Pick<LibraryFiltersProps, 'form' | 'tags' | 'tagColors' | 'onChange'>

/** The tags in the filter, each with its rule; a picker adds one, had by every row shown. */
const TagFilterField = ({ form, tags, tagColors, onChange }: TagFilterFieldProps) => {
  const picked = tagsInFilter(form.tags)
  const left = tags.filter((tag) => ruleOfTag({ tags: form.tags, tag }) === undefined)
  const setRule = ({ tag, rule }: { readonly tag: TagName; readonly rule: TagRule | undefined }) => {
    onChange({ ...form, tags: withTagRule({ tags: form.tags, tag, rule }) })
  }
  return (
    <div class="filters__tags">
      {picked.map(({ tag, rule }) => (
        <span key={tag} class={`tag-rule tag-rule--${rule}`}>
          <select
            class="tag-rule__rule"
            aria-label={`How the tag ${tag} filters`}
            value={rule}
            onChange={(event) => {
              const value = event.currentTarget.value
              setRule({ tag, rule: tagRules.find((each) => each === value) })
            }}
          >
            {tagRules.map((each) => (
              <option key={each} value={each}>
                {tagRuleNames[each]}
              </option>
            ))}
          </select>
          <TagChip tag={tag} colors={tagColors} />
          <button
            type="button"
            class="tag-rule__remove"
            aria-label={`Stop filtering by ${tag}`}
            onClick={() => {
              setRule({ tag, rule: undefined })
            }}
          >
            ×
          </button>
        </span>
      ))}
      {left.length === 0 ? null : (
        <select
          class="input input--small filters__add-tag"
          aria-label="Filter by a tag"
          value=""
          onChange={(event) => {
            const tag = event.currentTarget.value
            if (tag !== '') setRule({ tag, rule: 'all' })
          }}
        >
          <option value="">{picked.length === 0 ? 'Filter by tag…' : 'Another tag…'}</option>
          {left.map((tag) => (
            <option key={tag} value={tag}>
              {tag}
            </option>
          ))}
        </select>
      )}
    </div>
  )
}

/** Said before the tag: every row has it, one of these is had, no row has it. */
const tagRuleNames: Readonly<Record<TagRule, string>> = { all: 'has', any: 'any of', none: 'not' }
