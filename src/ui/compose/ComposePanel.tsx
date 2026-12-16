// Compose: a whole song at random from the library, to start from a grid that
// already has some shape; inside a nested section, that section alone, and
// the panel says so. One line: the genre, how many tracks and sections,
// and Reshuffle, the gesture the panel is for: another song at every press.
// Tempo, key, nesting, density, variety and the seed wait under "More". The
// song is composed from the loops the library's filter lets through: genre,
// tempo and key here are the same fields as in the library, and the panel
// says the whole filter in a line. The song it makes replaces the current
// one, after asking if that holds work of its own.

import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { complexityLimits } from '../../domain/compose.ts'
import { allKeys, declaredKey, keyName, unknownKey, type KeyState } from '../../domain/key.ts'
import { seedOf } from '../../domain/random.ts'
import { keyOfName } from '../format.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { explainComposeProblem, explainSupply } from '../messages.ts'
import { filterSummaryOf } from '../library/filterForm.ts'
import { isShapedByMore, nestingDepths, nestingLabels } from './composeForm.ts'
import type { Composer, ComposeState } from './useComposer.ts'

type ComposePanelProps = {
  readonly composer: Composer
  readonly genres: readonly string[]
  /** True while the grid in view holds nothing yet: the first press composes, the next ones reshuffle. */
  readonly gridIsEmpty: boolean
  /** Inside a nested section, its place in the song, "Intro / Keys": Compose then makes that section, not the song. */
  readonly nestedIn: string | undefined
}

const moreId = 'compose-more'

export const ComposePanel = ({ composer, genres, gridIsEmpty, nestedIn }: ComposePanelProps) => {
  const { form, change, filterForm, changeFilter } = composer
  // Open from the start when the fields under it are not at their defaults: nothing shapes the song unseen.
  const [more, setMore] = useState(() => isShapedByMore({ form, filter: filterForm }))
  return (
    <section class="compose" aria-label={nestedIn === undefined ? 'Compose a song' : `Compose ${nestedIn}`}>
      <div class="compose__row">
        {nestedIn === undefined ? null : (
          <p class="compose__scope" title="Compose fills the nested section in view, to the length, tempo and key of its cell. The rest of the song stays.">
            <span class="field__label">Composes</span>
            <span class="compose__scope-name">{nestedIn}</span>
          </p>
        )}
        <Field label="Genre">
          <select
            class="input input--small"
            value={filterForm.genre}
            onChange={(event) => {
              changeFilter({ ...filterForm, genre: event.currentTarget.value })
            }}
          >
            <option value="">Any genre</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tracks">
          <CountPicker
            value={form.tracks}
            limits={complexityLimits.tracks}
            onChange={(tracks) => {
              change({ ...form, tracks })
            }}
          />
        </Field>
        <Field label="Sections">
          <CountPicker
            value={form.sections}
            limits={complexityLimits.sections}
            onChange={(sections) => {
              change({ ...form, sections })
            }}
          />
        </Field>
        <button
          type="button"
          class="button button--small compose__more-switch"
          aria-expanded={more}
          aria-controls={moreId}
          onClick={() => {
            setMore(!more)
          }}
        >
          {more ? 'Less' : 'More'}
          <span class={`caret${more ? ' is-open' : ''}`} aria-hidden="true" />
        </button>
        <div class="compose__act">
          <ComposeStatus composer={composer} nested={nestedIn !== undefined} />
          <ComposeActions composer={composer} gridIsEmpty={gridIsEmpty} nested={nestedIn !== undefined} />
        </div>
      </div>
      {more ? <MoreFields composer={composer} /> : null}
      <FilterSummary composer={composer} />
    </section>
  )
}

// --- the line's end: what is going on, and what to do ------------------------------------------------

type ComposeStatusProps = { readonly composer: Composer; readonly nested: boolean }

const ComposeStatus = ({ composer: { state, supply, form, changed, libraryIsEmpty }, nested }: ComposeStatusProps) => {
  switch (state.type) {
    case 'idle':
      return (
        <span class="compose__status meta numeric" aria-live="polite" title={explainSupply(supply)}>
          {/* Said in the line, not only in its tooltip: with few fragments the song repeats them. */}
          {supply.type === 'repeated' ? <span class="compose__repeats">some repeat</span> : null}
          <span class="compose__seed-note">seed {form.seed}</span>
          {/* The fields shape the next song, not the one in place: said, so a change does not look ignored. */}
          {changed ? <span class="compose__pending">changes apply at the next {nested ? 'Compose' : 'Reshuffle'}</span> : null}
        </span>
      )
    case 'failed':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          {explainComposeProblem({ problem: state.problem, libraryIsEmpty })}
        </span>
      )
    case 'confirming':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          {nested ? 'Replace what is in this section?' : 'Replace the song you edited?'}
        </span>
      )
    case 'applying':
      return (
        <span class="compose__status status status--running" role="status">
          <span class="spinner" aria-hidden="true" />
          Composing…
        </span>
      )
  }
}

type ComposeActionsProps = Pick<ComposePanelProps, 'composer' | 'gridIsEmpty'> & { readonly nested: boolean }

const ComposeActions = ({ composer, gridIsEmpty, nested }: ComposeActionsProps) =>
  composer.state.type === 'confirming' ? (
    <>
      <button type="button" class="button button--tonal" onClick={composer.cancel}>
        Keep it
      </button>
      <button type="button" class="button button--soft" onClick={composer.confirm}>
        Replace
      </button>
    </>
  ) : (
    <button
      type="button"
      class="button button--soft compose__reshuffle"
      disabled={composer.state.type === 'applying'}
      title={`${gridIsEmpty ? 'A random' : 'Another random'} ${nested ? 'section, in place of the one in view' : 'song'}${gridIsEmpty ? ', from the library' : ', from the next seed'}`}
      onClick={gridIsEmpty ? composer.compose : composer.reshuffle}
    >
      {gridIsEmpty ? 'Compose' : 'Reshuffle'}
    </button>
  )

// --- what it composes from ------------------------------------------------------------------------------

/** The library's filter in a line, and how many loops it lets through: "lo-fi · #dark · 80–95 BPM — 23 loops". */
const FilterSummary = ({ composer: { filter, matching, shown } }: { readonly composer: Composer }) => {
  const parts = filterSummaryOf(filter)
  return (
    <p class="compose__from meta" title="Compose uses the loops the library's filters let through: change them here or in the library">
      <span class="compose__from-filter">{parts.length === 0 ? 'The whole library' : parts.join(' · ')}</span>
      {' — '}
      <span class="compose__count numeric">
        {matching} {matching === 1 ? 'loop' : 'loops'}
        {/* One-shots and long fragments the library shows are left out: said, so the two counts do not disagree unexplained. */}
        {shown === matching ? null : ` of ${String(shown)} fragments shown`}
      </span>
    </p>
  )
}

// --- under "More" ---------------------------------------------------------------------------------------

const MoreFields = ({ composer: { form, filterForm, state, change, changeFilter, compose } }: { readonly composer: Composer }) => (
  <div class="compose__row compose__more" id={moreId}>
    <Field label="BPM">
      <span class="filters__bpm">
        <input
          class="input input--small input--bpm numeric"
          type="number"
          min="0"
          placeholder="min"
          aria-label="Lowest BPM"
          value={filterForm.bpmMin}
          onInput={(event) => {
            changeFilter({ ...filterForm, bpmMin: event.currentTarget.value })
          }}
        />
        <span class="filters__dash">–</span>
        <input
          class="input input--small input--bpm numeric"
          type="number"
          min="0"
          placeholder="max"
          aria-label="Highest BPM"
          value={filterForm.bpmMax}
          onInput={(event) => {
            changeFilter({ ...filterForm, bpmMax: event.currentTarget.value })
          }}
        />
      </span>
    </Field>
    <Field label="Key">
      <KeyPicker
        value={keyStateOf(filterForm.key)}
        label="Key, or its relative"
        noneText="Any key"
        size="small"
        onChange={(picked) => {
          changeFilter({ ...filterForm, key: picked.type === 'declared' ? keyName(picked.key) : '' })
        }}
      />
    </Field>
    <Field label="Nesting">
      <select
        class="input input--small"
        value={form.depth}
        onChange={(event) => {
          const depth = nestingDepths.find((each) => String(each) === event.currentTarget.value)
          if (depth !== undefined) change({ ...form, depth })
        }}
      >
        {nestingDepths.map((depth) => (
          <option key={depth} value={depth}>
            {nestingLabels[depth]}
          </option>
        ))}
      </select>
    </Field>
    <Field label="Density" hint="How many cells sound">
      <Percent
        value={form.densityPercent}
        onChange={(densityPercent) => {
          change({ ...form, densityPercent })
        }}
      />
    </Field>
    <Field label="Variety" hint="How often a track changes loop between sections">
      <Percent
        value={form.varietyPercent}
        onChange={(varietyPercent) => {
          change({ ...form, varietyPercent })
        }}
      />
    </Field>
    <form
      class="compose__seed"
      onSubmit={(event) => {
        event.preventDefault()
        compose()
      }}
    >
      <Field label="Seed" hint="The same seed and settings always give the same song">
        <input
          class="input input--small input--seed numeric"
          type="number"
          min="0"
          value={form.seed}
          onChange={(event) => {
            change({ ...form, seed: seedOf(Number(event.currentTarget.value)) })
          }}
        />
      </Field>
      <button
        type="submit"
        class="button button--tonal button--small"
        disabled={isBusy(state)}
        title="Compose from exactly this seed"
      >
        Use seed
      </button>
    </form>
  </div>
)

const isBusy = (state: ComposeState): boolean => state.type === 'applying' || state.type === 'confirming'

type FieldProps = { readonly label: string; readonly hint?: string; readonly children: ComponentChildren }

const Field = ({ label, hint, children }: FieldProps) => (
  <label class="field compose__field" title={hint}>
    <span class="field__label">{label}</span>
    {children}
  </label>
)

type CountPickerProps = {
  readonly value: number
  readonly limits: { readonly min: number; readonly max: number }
  readonly onChange: (value: number) => void
}

const CountPicker = ({ value, limits, onChange }: CountPickerProps) => (
  <select
    class="input input--small numeric"
    value={value}
    onChange={(event) => {
      onChange(Number(event.currentTarget.value))
    }}
  >
    {Array.from({ length: limits.max - limits.min + 1 }, (_, index) => limits.min + index).map((count) => (
      <option key={count} value={count}>
        {count}
      </option>
    ))}
  </select>
)

type PercentProps = { readonly value: number; readonly onChange: (value: number) => void }

const Percent = ({ value, onChange }: PercentProps) => (
  <span class="compose__percent">
    <input
      class="compose__range"
      type="range"
      min="0"
      max="100"
      step="5"
      value={value}
      onInput={(event) => {
        onChange(Number(event.currentTarget.value))
      }}
    />
    <span class="meta numeric">{value}%</span>
  </span>
)

const keyStateOf = (name: string): KeyState => {
  const key = keyOfName({ name, keys: allKeys })
  return key === undefined ? unknownKey : declaredKey(key)
}
