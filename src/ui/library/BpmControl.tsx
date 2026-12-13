// A fragment's tempo, in its state: declared, estimated or unknown, each drawn
// differently. Click to type it; ÷2 and ×2 fix the usual half/double-time slip.

import { useState } from 'preact/hooks'
import { correctBpm, type BpmSource, type BpmState } from '../../domain/bpm.ts'
import { formatBpm } from '../format.ts'

type BpmControlProps = { readonly bpm: BpmState; readonly onChange: (bpm: BpmState) => void }

export const BpmControl = ({ bpm, onChange }: BpmControlProps) => {
  const [editing, setEditing] = useState(false)
  const commit = (text: string) => {
    setEditing(false)
    const value = Number(text)
    if (text.trim() !== '' && Number.isFinite(value) && value > 0 && value !== valueOf(bpm))
      onChange({ type: 'declared', bpm: value, source: 'manual' })
  }
  return editing ? (
    <input
      class="input input--small input--bpm numeric"
      type="number"
      min="20"
      max="400"
      step="0.1"
      aria-label="Tempo in BPM"
      value={valueOf(bpm) ?? ''}
      ref={(input) => input?.focus()}
      onBlur={(event) => {
        commit(event.currentTarget.value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') commit(event.currentTarget.value)
        if (event.key === 'Escape') setEditing(false)
      }}
    />
  ) : (
    <button
      type="button"
      class={`bpm numeric bpm--${bpm.type}`}
      title={describe(bpm)}
      onClick={() => {
        setEditing(true)
      }}
    >
      <span class={`bpm__value bpm__value--${bpm.type}`}>{figureOf(bpm)}</span>
      <span class="bpm__unit">BPM</span>
    </button>
  )
}

/** The half/double-time fixes: secondary, so the row shows them when pointed at or focused. */
export const BpmCorrections = ({ bpm, onChange }: BpmControlProps) => (
  <>
    <button
      type="button"
      class="button button--icon numeric"
      aria-label="Half the tempo"
      title="Half the tempo"
      disabled={bpm.type === 'unknown'}
      onClick={() => {
        onChange(correctBpm({ state: bpm, correction: 'halve' }))
      }}
    >
      ÷2
    </button>
    <button
      type="button"
      class="button button--icon numeric"
      aria-label="Double the tempo"
      title="Double the tempo"
      disabled={bpm.type === 'unknown'}
      onClick={() => {
        onChange(correctBpm({ state: bpm, correction: 'double' }))
      }}
    >
      ×2
    </button>
  </>
)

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
