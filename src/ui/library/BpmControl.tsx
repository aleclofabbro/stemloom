// A fragment's tempo, in its state: declared, estimated or unknown, each drawn
// differently. Click to type it; ÷2 and ×2 fix the usual half/double-time slip.

import { useEffect, useRef, useState } from 'preact/hooks'
import { bpmLimits, correctBpm, declareBpm, type BpmCorrection, type BpmSource, type BpmState } from '../../domain/bpm.ts'
import { formatBpm } from '../format.ts'

type BpmControlProps = { readonly bpm: BpmState; readonly onChange: (bpm: BpmState) => void }

/** Typing a tempo: idle, being typed, or typed out of range (the field stays open and says the limits). */
type Editing = { readonly type: 'idle' } | { readonly type: 'typing' } | { readonly type: 'out_of_range' }

export const BpmControl = ({ bpm, onChange }: BpmControlProps) => {
  const [editing, setEditing] = useState<Editing>({ type: 'idle' })
  const button = useRef<HTMLButtonElement>(null)
  // Enter and Escape close the field from the keyboard: the focus goes back to the tempo, not to the page.
  const refocus = useRef(false)
  // Escape closes the field; the blur that follows must not commit what was typed.
  const cancelled = useRef(false)
  useEffect(() => {
    if (editing.type !== 'idle' || !refocus.current) return
    refocus.current = false
    button.current?.focus()
  }, [editing.type])
  /** What was typed: blank or unchanged leaves the tempo; out of range keeps typing, unless the field is being left. */
  const commit = ({ text, leaving }: { readonly text: string; readonly leaving: boolean }) => {
    const value = Number(text)
    if (text.trim() === '' || value === valueOf(bpm)) {
      setEditing({ type: 'idle' })
      return
    }
    const declared = declareBpm(value)
    if (declared.type === 'failed') {
      setEditing(leaving ? { type: 'idle' } : { type: 'out_of_range' })
      return
    }
    setEditing({ type: 'idle' })
    onChange(declared.value)
  }
  if (editing.type === 'idle')
    return (
      <button
        ref={button}
        type="button"
        class={`bpm numeric bpm--${bpm.type}`}
        title={describe(bpm)}
        onClick={() => {
          cancelled.current = false
          setEditing({ type: 'typing' })
        }}
      >
        <span class={`bpm__value bpm__value--${bpm.type}`}>{figureOf(bpm)}</span>
        <span class="bpm__unit">BPM</span>
      </button>
    )
  return (
    <span class="bpm-edit">
      <input
        class="input input--small input--bpm numeric"
        type="number"
        min={bpmLimits.min}
        max={bpmLimits.max}
        step="0.1"
        aria-label="Tempo in BPM"
        aria-invalid={editing.type === 'out_of_range'}
        title={limitsText}
        // Not controlled: a value refused stays in the field, to correct.
        defaultValue={String(valueOf(bpm) ?? '')}
        ref={(input) => {
          if (input !== null && document.activeElement !== input) input.focus()
        }}
        onBlur={(event) => {
          if (cancelled.current) return
          commit({ text: event.currentTarget.value, leaving: true })
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            // Its activation would land on the tempo button the focus goes back to, and open the field again.
            event.preventDefault()
            refocus.current = true
            commit({ text: event.currentTarget.value, leaving: false })
          }
          if (event.key === 'Escape') {
            // The tempo stays as it was; the same press closes nothing else.
            event.preventDefault()
            event.stopPropagation()
            cancelled.current = true
            refocus.current = true
            setEditing({ type: 'idle' })
          }
        }}
      />
      {editing.type === 'out_of_range' ? (
        <span class="bpm-edit__problem" role="alert">
          {limitsText}
        </span>
      ) : null}
    </span>
  )
}

const limitsText = `From ${String(bpmLimits.min)} to ${String(bpmLimits.max)} BPM. Escape keeps the tempo as it was.`

/** The half/double-time fixes: secondary, so the row shows them when pointed at or focused. */
export const BpmCorrections = ({ bpm, onChange }: BpmControlProps) => (
  <>
    <button
      type="button"
      class="button button--icon numeric"
      aria-label="Half the tempo"
      title="Half the tempo"
      disabled={!canCorrect({ bpm, correction: 'halve' })}
      onClick={() => {
        correctWith({ bpm, correction: 'halve', onChange })
      }}
    >
      ÷2
    </button>
    <button
      type="button"
      class="button button--icon numeric"
      aria-label="Double the tempo"
      title="Double the tempo"
      disabled={!canCorrect({ bpm, correction: 'double' })}
      onClick={() => {
        correctWith({ bpm, correction: 'double', onChange })
      }}
    >
      ×2
    </button>
  </>
)

type CorrectionInput = { readonly bpm: BpmState; readonly correction: BpmCorrection }

// Only a known tempo that stays within the limits.
const canCorrect = ({ bpm, correction }: CorrectionInput): boolean =>
  bpm.type !== 'unknown' && correctBpm({ state: bpm, correction }).type === 'ok'

const correctWith = ({ bpm, correction, onChange }: CorrectionInput & Pick<BpmControlProps, 'onChange'>): void => {
  const corrected = correctBpm({ state: bpm, correction })
  if (corrected.type === 'ok') onChange(corrected.value)
}

const valueOf = (bpm: BpmState): number | undefined => (bpm.type === 'unknown' ? undefined : bpm.bpm)

const figureOf = (bpm: BpmState): string => {
  switch (bpm.type) {
    case 'declared':
      return formatBpm(bpm.bpm)
    case 'estimated_from_duration':
      return `~${formatBpm(bpm.bpm)}`
    case 'unknown':
      return '?'
  }
}

const sourceNames: Readonly<Record<BpmSource, string>> = {
  brief: 'the brief',
  file_name: 'the file name',
  manual: 'you',
  demo: 'the demo pack',
}

const describe = (bpm: BpmState): string => {
  switch (bpm.type) {
    case 'declared':
      return `Declared by ${sourceNames[bpm.source]}. Click to change.`
    case 'estimated_from_duration':
      return `Estimated from the duration, as ${String(bpm.bars)} bars. Click to set it.`
    case 'unknown':
      return 'Unknown tempo. Click to set it.'
  }
}
