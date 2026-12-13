// Compose: a whole song at random from the library, to start from a grid that
// already has some shape. Genre first, tempo and key if wanted, a few knobs
// for the shape, and a seed; "Reshuffle" tries the next seed. The song it
// makes replaces the current one, after asking if that holds work of its own.

import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { isEqual } from 'radashi'
import { replaceSong } from '../../app/replaceSong.ts'
import { complexityLimits, composeSong, type Composition, type ComposeProblem } from '../../domain/compose.ts'
import { emptyGrid, type Grid } from '../../domain/grid.ts'
import { allKeys, declaredKey, keyName, unknownKey, type KeyState } from '../../domain/key.ts'
import { searchLibrary } from '../../domain/library.ts'
import { nextSeed, seedOf, type Seed } from '../../domain/random.ts'
import { keyOfName } from '../format.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { explainComposeProblem, explainSupply } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Notice } from '../shell/notice.ts'
import {
  complexityOf,
  compositionFilterOf,
  initialComposeForm,
  nestingDepths,
  nestingLabels,
  type ComposeForm,
} from './composeForm.ts'

type ComposePanelProps = {
  readonly session: ProjectSession
  readonly genres: readonly string[]
  /** After the song was replaced: the view goes back to it. */
  readonly onComposed: () => void
  readonly onNotice: (notice: Notice) => void
}

type ComposeState =
  | { readonly type: 'idle' }
  | { readonly type: 'failed'; readonly problem: ComposeProblem }
  /** The song holds work of its own: the composition waits for a yes. */
  | { readonly type: 'confirming'; readonly composition: Composition }
  | { readonly type: 'applying' }

export const ComposePanel = ({ session, genres, onComposed, onNotice }: ComposePanelProps) => {
  const { library, song } = session.project
  const [form, setForm] = useState(initialComposeForm)
  const [state, setState] = useState<ComposeState>({ type: 'idle' })
  // The last song composed here: replacing it again loses nothing made by hand.
  const [lastComposed, setLastComposed] = useState<Grid>(emptyGrid)
  const matching = searchLibrary({ fragments: library, filter: compositionFilterOf(form) }).length
  const change = (next: ComposeForm) => {
    setForm(next)
    if (state.type !== 'applying') setState({ type: 'idle' })
  }

  const apply = async (composition: Composition) => {
    setState({ type: 'applying' })
    const facts = await replaceSong({ ports: session.ports, song, next: composition.grid })
    session.record(facts)
    setLastComposed(composition.grid)
    setState({ type: 'idle' })
    const supply = explainSupply(composition.supply)
    if (supply !== undefined) onNotice({ type: 'info', text: supply })
    onComposed()
  }

  const compose = (seed: Seed) => {
    const outcome = composeSong({ library, filter: compositionFilterOf(form), complexity: complexityOf(form), seed })
    if (outcome.type === 'failed') {
      setState({ type: 'failed', problem: outcome.error })
      return
    }
    if (isEmpty(song) || isEqual(song, lastComposed)) void apply(outcome.value)
    else setState({ type: 'confirming', composition: outcome.value })
  }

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
        <span class="compose__matching meta numeric" aria-live="polite">
          {matching} {matching === 1 ? 'fragment' : 'fragments'}
        </span>
      </div>
      <div class="compose__row">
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
      </div>
      <div class="compose__foot">
        <ComposeStatus state={state} />
        {state.type === 'confirming' ? (
          <>
            <button
              type="button"
              class="button button--tonal"
              onClick={() => {
                setState({ type: 'idle' })
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              class="button button--primary"
              onClick={() => {
                void apply(state.composition)
              }}
            >
              Replace
            </button>
          </>
        ) : (
          <>
            <label class="compose__seed">
              <span class="field__label">Seed</span>
              <input
                class="input input--inline input--number numeric"
                type="number"
                min="0"
                aria-label="Seed"
                value={form.seed}
                onChange={(event) => {
                  change({ ...form, seed: seedOf(Number(event.currentTarget.value)) })
                }}
              />
            </label>
            <button
              type="button"
              class="button button--tonal"
              disabled={state.type === 'applying'}
              title="Compose again from the next seed"
              onClick={() => {
                const seed = nextSeed(form.seed)
                setForm({ ...form, seed })
                compose(seed)
              }}
            >
              Reshuffle
            </button>
            <button
              type="button"
              class="button button--primary"
              disabled={state.type === 'applying'}
              title="Replace the song with a composition from this seed"
              onClick={() => {
                compose(form.seed)
              }}
            >
              Compose
            </button>
          </>
        )}
      </div>
    </section>
  )
}

const ComposeStatus = ({ state }: { readonly state: ComposeState }) => {
  switch (state.type) {
    case 'idle':
      return <span class="compose__status hint">A random start, to correct by hand.</span>
    case 'failed':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          {explainComposeProblem(state.problem)}
        </span>
      )
    case 'confirming':
      return (
        <span class="compose__status hint hint--warning" role="alert">
          Replace the current song? Its tracks and sections will be removed.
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

const isEmpty = (grid: Grid): boolean => grid.tracks.length === 0 && grid.sections.length === 0

const keyStateOf = (name: string): KeyState => {
  const key = keyOfName({ name, keys: allKeys })
  return key === undefined ? unknownKey : declaredKey(key)
}
