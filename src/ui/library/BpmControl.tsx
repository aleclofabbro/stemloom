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
  return (
    <span class="bpm">
      {editing ? (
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
          class={`bpm__value numeric bpm__value--${bpm.type}`}
          title={describe(bpm)}
          onClick={() => {
            setEditing(true)
          }}
        >
          {labelOf(bpm)}
        </button>
      )}
      <button
        type="button"
        class="button button--icon"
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
        class="button button--icon"
        title="Double the tempo"
        disabled={bpm.type === 'unknown'}
        onClick={() => {
          onChange(correctBpm({ state: bpm, correction: 'double' }))
        }}
      >
        ×2
      </button>
    </span>
  )
}

const valueOf = (bpm: BpmState): number | undefined => (bpm.type === 'unknown' ? undefined : bpm.bpm)

const labelOf = (bpm: BpmState): string => {
  switch (bpm.type) {
    case 'declared':
      return `${formatBpm(bpm.bpm)} BPM`
    case 'estimated_from_duration':
      return `~${formatBpm(bpm.bpm)} BPM`
    case 'unknown':
      return '? BPM'
  }
}

const sourceNames: Readonly<Record<BpmSource, string>> = {
  brief: 'the brief',
  file_name: 'the file name',
  manual: 'you',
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
