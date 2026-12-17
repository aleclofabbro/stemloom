// The few turns a cell and a clip take, in a small panel: semitones more, its
// own key kept, half or double time and a gain for a cell; a level and the
// formants kept for a clip. Every change is one step, undone like the others;
// Reset takes the whole tweak back to none.

import { useEffect, useRef } from 'preact/hooks'
import { isNoClipTweak, isNoLoopTweak, noClipTweak, noLoopTweak, tweakLimits, type ClipTweak, type LoopTweak, type TimeFeel } from '../../domain/tweak.ts'
import { CommitNumber } from '../grid/commitInputs.tsx'

type LoopTweakPanelProps = {
  /** What the cell holds: "Lazy drums", "Nested section". */
  readonly name: string
  readonly tweak: LoopTweak
  /** Only what changes. */
  readonly onChange: (patch: Partial<LoopTweak>) => void
  readonly onClose: () => void
}

/** How one cell plays what it holds; the others that hold the same loop stay as they are. */
export const LoopTweakPanel = ({ name, tweak, onChange, onClose }: LoopTweakPanelProps) => {
  const change = onChange
  const panel = usePanelFocus(onClose)
  return (
    <div ref={panel} class="tweak-panel cell__tweak" role="group" aria-label={`Tweak ${name} in this cell`}>
      <label class="tweak-panel__field" title="Semitones more, up or down, on top of any move to the section key">
        <span>Semitones</span>
        <CommitNumber
          value={tweak.semitones}
          label={`Semitones more for ${name}`}
          min={tweakLimits.semitones.min}
          max={tweakLimits.semitones.max}
          step={1}
          onCommit={(semitones) => {
            change({ semitones: Math.round(semitones) })
          }}
        />
      </label>
      <label class="tweak-panel__field" title="Not moved to the section key: only the semitones above move it">
        <input
          type="checkbox"
          checked={tweak.pitch === 'keep'}
          onChange={(event) => {
            change({ pitch: event.currentTarget.checked ? 'keep' : 'follow' })
          }}
        />
        <span>Keep original key</span>
      </label>
      <label class="tweak-panel__field">
        <span>Time</span>
        <select
          class="input input--inline"
          aria-label={`Time of ${name}`}
          value={tweak.time}
          onChange={(event) => {
            change({ time: event.currentTarget.value as TimeFeel })
          }}
        >
          {timeFeels.map(({ value, label, title }) => (
            <option key={value} value={value} title={title}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <GainField
        value={tweak.gainDb}
        label={`Gain of ${name} in this cell`}
        title="Louder or softer than the clip plays elsewhere"
        onCommit={(gainDb) => {
          change({ gainDb })
        }}
      />
      <PanelActions
        resettable={!isNoLoopTweak(tweak)}
        onReset={() => {
          onChange(noLoopTweak)
        }}
        onClose={onClose}
      />
    </div>
  )
}

type ClipTweakPanelProps = {
  readonly name: string
  readonly tweak: ClipTweak
  /** Only what changes. */
  readonly onChange: (patch: Partial<ClipTweak>) => void
  readonly onClose: () => void
}

/** How a clip plays in every cell that holds it. */
export const ClipTweakPanel = ({ name, tweak, onChange, onClose }: ClipTweakPanelProps) => {
  const panel = usePanelFocus(onClose)
  return (
    <div ref={panel} class="fragment__panel tweak-panel" role="group" aria-label={`Tweak ${name} in every cell`}>
      <span class="hint">How it plays in every cell that holds it; a cell can add its own.</span>
      <GainField
        value={tweak.gainDb}
        label={`Gain of ${name}`}
        title="Its level in every cell, before a cell's own gain"
        onCommit={(gainDb) => {
          onChange({ gainDb })
        }}
      />
      <label class="tweak-panel__field" title="When it is moved to another key, its voice keeps its colour: best on vocals">
        <input
          type="checkbox"
          checked={tweak.formants}
          onChange={(event) => {
            onChange({ formants: event.currentTarget.checked })
          }}
        />
        <span>Keep formants when shifted</span>
      </label>
      <PanelActions
        resettable={!isNoClipTweak(tweak)}
        onReset={() => {
          onChange(noClipTweak)
        }}
        onClose={onClose}
      />
    </div>
  )
}

// --- one level down ------------------------------------------------------------------------

const timeFeels: readonly { readonly value: TimeFeel; readonly label: string; readonly title: string }[] = [
  { value: 'normal', label: 'Normal', title: 'At the section tempo' },
  { value: 'half', label: 'Half time', title: 'Half as fast, over twice the bars' },
  { value: 'double', label: 'Double time', title: 'Twice as fast, over half the bars' },
]

type GainFieldProps = {
  readonly value: number
  readonly label: string
  readonly title: string
  readonly onCommit: (gainDb: number) => void
}

const GainField = ({ value, label, title, onCommit }: GainFieldProps) => {
  const { min, max } = tweakLimits.gainDb
  return (
    <label class="tweak-panel__field" title={title}>
      <span>Gain</span>
      <CommitNumber
        value={value}
        label={label}
        min={min}
        max={max}
        step={0.5}
        onCommit={(gainDb) => {
          onCommit(Math.min(max, Math.max(min, gainDb)))
        }}
      />
      <span class="meta">dB</span>
    </label>
  )
}

type PanelActionsProps = { readonly resettable: boolean; readonly onReset: () => void; readonly onClose: () => void }

const PanelActions = ({ resettable, onReset, onClose }: PanelActionsProps) => (
  <span class="fragment__panel-actions">
    <button type="button" class="button button--soft button--small" disabled={!resettable} onClick={onReset}>
      Reset
    </button>
    <button type="button" class="button button--tonal button--small" onClick={onClose}>
      Close
    </button>
  </span>
)

// Opened, the focus goes to its first field; Escape closes it.
const usePanelFocus = (onClose: () => void) => {
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const element = panel.current
    if (element === null) return undefined
    const onKey = (event: KeyboardEvent) => {
      // A field's own Escape (put back what it showed) comes first.
      if (event.key !== 'Escape' || event.defaultPrevented) return
      event.preventDefault()
      onClose()
    }
    element.addEventListener('keydown', onKey)
    return () => {
      element.removeEventListener('keydown', onKey)
    }
  }, [onClose])
  return panel
}
