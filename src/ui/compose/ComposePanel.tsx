// Compose: a whole song at random from the library, to start from a grid that
// already has some shape. One line: the genre, how many tracks and sections,
// and Reshuffle, the gesture the panel is for: another song at every press.
// Tempo, key, nesting, density, variety and the seed wait under "More". The
// song it makes replaces the current one, after asking if that holds work of
// its own.

import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { complexityLimits } from '../../domain/compose.ts'
import { allKeys, declaredKey, keyName, unknownKey, type KeyState } from '../../domain/key.ts'
import { seedOf } from '../../domain/random.ts'
import { keyOfName } from '../format.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { explainComposeProblem, explainSupply } from '../messages.ts'
import { isShapedByMore, nestingDepths, nestingLabels } from './composeForm.ts'
import type { Composer, ComposeState } from './useComposer.ts'

type ComposePanelProps = {
  readonly composer: Composer
  readonly genres: readonly string[]
  /** True while there is no song yet: the first press composes, the next ones reshuffle. */
  readonly songIsEmpty: boolean
}

const moreId = 'compose-more'

export const ComposePanel = ({ composer, genres, songIsEmpty }: ComposePanelProps) => {
  const { form, change } = composer
  // Open from the start when the fields under it are not at their defaults: nothing shapes the song unseen.
  const [more, setMore] = useState(() => isShapedByMore(form))
  return (
    <section class="compose" aria-label="Compose a song">
      <div class="compose__row">
        <Field label="Genre">
          <select
            class="input input--small"
            value={form.genre}
            onChange={(event) => {
              change({ ...form, genre: event.currentTarget.value })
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
          <ComposeStatus composer={composer} />
          <ComposeActions composer={composer} songIsEmpty={songIsEmpty} />
        </div>
      </div>
      {more ? <MoreFields composer={composer} /> : null}
    </section>
  )
}

// --- the line's end: what is going on, and what to do ------------------------------------------------

const ComposeStatus = ({ composer: { state, matching, supply, form } }: { readonly composer: Composer }) => {
  switch (state.type) {
    case 'idle':
      return (
        <span class="compose__status meta numeric" aria-live="polite" title={explainSupply(supply)}>
          <span class="compose__count">
            {matching} {matching === 1 ? 'fragment' : 'fragments'}
          </span>
          {/* Said in the line, not only in its tooltip: with few fragments the song repeats them. */}
          {supply.type === 'repeated' ? <span class="compose__repeats">some repeat</span> : null}
          <span class="compose__seed-note">seed {form.seed}</span>
        </span>
      )
    case 'failed':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          {explainComposeProblem(state.problem)}
        </span>
      )
    case 'confirming':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          Replace the song you edited?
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

type ComposeActionsProps = Pick<ComposePanelProps, 'composer' | 'songIsEmpty'>

const ComposeActions = ({ composer, songIsEmpty }: ComposeActionsProps) =>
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
      title={songIsEmpty ? 'A random song from the library' : 'Another random song, from the next seed'}
      onClick={songIsEmpty ? composer.compose : composer.reshuffle}
    >
      {songIsEmpty ? 'Compose' : 'Reshuffle'}
    </button>
  )

// --- under "More" ---------------------------------------------------------------------------------------

const MoreFields = ({ composer: { form, state, change, compose } }: { readonly composer: Composer }) => (
  <div class="compose__row compose__more" id={moreId}>
    <Field label="BPM">
      <span class="filters__bpm">
        <input
          class="input input--small input--bpm numeric"
          type="number"
          min="0"
          placeholder="min"
          aria-label="Lowest BPM"
          value={form.bpmMin}
          onInput={(event) => {
            change({ ...form, bpmMin: event.currentTarget.value })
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
            change({ ...form, bpmMax: event.currentTarget.value })
          }}
        />
      </span>
    </Field>
    <Field label="Key">
      <KeyPicker
        value={keyStateOf(form.key)}
        label="Key, or its relative"
        noneText="Any key"
        size="small"
        onChange={(picked) => {
          change({ ...form, key: picked.type === 'declared' ? keyName(picked.key) : '' })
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
