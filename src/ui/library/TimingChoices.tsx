// How a fragment's length agrees with its tempo and its bars, on its row: a
// chip when it is off them (stretched to them, kept as cut, or too far off),
// or when only its bars give its tempo. Pressed, it opens the choices in the
// row: stretch or keep, the tempo its bars give, half or double time, the
// bars it lasts. Each is one description, undone like the others.

import type { OwnTiming } from '../../domain/timing.ts'
import type { TimingFix } from '../../domain/timingFixes.ts'
import { formatBpm } from '../format.ts'
import { explainTiming, timingFixLabel, timingMark, type TimingMark } from '../messages.ts'

type TimingChipProps = {
  readonly timing: OwnTiming
  readonly fixes: readonly TimingFix[]
  /** Whether its choices are open in the row. */
  readonly open: boolean
  readonly onToggle: () => void
}

export const TimingChip = ({ timing, fixes, open, onToggle }: TimingChipProps) => {
  const mark = chipMarkOf({ timing, fixes })
  if (mark === undefined) return null
  return (
    <button
      type="button"
      class={`timing-chip numeric ${mark.tone === 'flag' ? 'flag' : 'chip'}`}
      aria-expanded={open}
      title={`${titleOf(timing)} ${open ? 'Press to close.' : 'Press for the choices.'}`}
      onClick={onToggle}
    >
      {mark.text}
    </button>
  )
}

type TimingChoicesProps = {
  readonly name: string
  readonly timing: OwnTiming
  readonly fixes: readonly TimingFix[]
  readonly onFix: (fix: TimingFix) => void
  readonly onClose: () => void
}

/** What the chip means, and what can be done about it. */
export const TimingChoices = ({ name, timing, fixes, onFix, onClose }: TimingChoicesProps) => (
  <div class="fragment__panel timing-choices" role="group" aria-label={`Timing of ${name}`}>
    <span class="hint">{titleOf(timing)}</span>
    <span class="fragment__panel-actions">
      {fixes.map((fix) => (
        <button
          key={fix.type}
          type="button"
          class="button button--soft button--small numeric"
          onClick={() => {
            onFix(fix)
          }}
        >
          {timingFixLabel(fix)}
        </button>
      ))}
      <button type="button" class="button button--tonal button--small" onClick={onClose}>
        Close
      </button>
    </span>
  </div>
)

// --- one level down ------------------------------------------------------------------------

type ChipMarkInput = { readonly timing: OwnTiming; readonly fixes: readonly TimingFix[] }

// Off its bars, as the cells mark it; exact by its bars alone, the tempo they give, to declare.
const chipMarkOf = ({ timing, fixes }: ChipMarkInput): TimingMark | undefined => {
  if (timing.type === 'exact' && fixes.length > 0) return { text: `= ${formatBpm(timing.bpm)} BPM`, tone: 'quiet' }
  return timingMark(timing)
}

const titleOf = (timing: OwnTiming): string => {
  if (timing.type === 'exact') return `Its ${String(timing.bars)} declared ${timing.bars === 1 ? 'bar' : 'bars'} give it ${formatBpm(timing.bpm)} BPM.`
  return explainTiming(timing) ?? ''
}
