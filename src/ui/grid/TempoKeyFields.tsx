// The tempo and key of the song, of a section or of a nested grid, as two
// fields: a value of its own reads as set, one it follows is drawn faint,
// with where it comes from when pointed at. Typing a tempo or picking a key
// sets one of its own; going back to following is a command of its own.

import { formatBpm } from '../format.ts'
import { own, sectionLimits, tempoAndKeyOf, type GridParams, type TempoAndKey } from '../../domain/grid.ts'
import { keyName, type KeyState } from '../../domain/key.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { CommitNumber } from './commitInputs.tsx'

type TempoKeyFieldsProps = {
  readonly params: GridParams
  /** What it follows, as that plays. */
  readonly within: TempoAndKey
  /** What it follows, in words: "the song", "Verse". */
  readonly from: string
  /** Whose tempo and key, in the fields' labels: "Verse", "the song". */
  readonly of: string
  /** Only what changed. */
  readonly onParams: (params: Partial<GridParams>) => void
}

export const TempoKeyFields = ({ params, within, from, of, onParams }: TempoKeyFieldsProps) => {
  const { tempo, key } = tempoAndKeyOf({ params, within })
  const tempoFollows = params.tempo.type === 'inherited'
  const keyFollows = params.key.type === 'inherited'
  return (
    <>
      <label
        class={`param${tempoFollows ? ' is-inherited' : ''}`}
        title={tempoFollows ? `${formatBpm(tempo.bpm)} BPM, from ${from}. Type a tempo to set its own.` : undefined}
      >
        <CommitNumber
          label={`Tempo of ${of} in BPM`}
          value={tempo.bpm}
          min={sectionLimits.bpm.min}
          max={sectionLimits.bpm.max}
          step={1}
          onCommit={(bpm) => {
            onParams({ tempo: own({ bpm }) })
          }}
        />
        <span class="param__unit">BPM</span>
      </label>
      <span class={`param${keyFollows ? ' is-inherited' : ''}`}>
        <KeyPicker
          value={key}
          label={`Key of ${of}`}
          noneText="No key"
          size="inline"
          // A key it follows is not missing here: where it is set, it is.
          flagsNone={!keyFollows}
          title={keyFollows ? `${keyText(key)}, from ${from}. Pick a key to set its own.` : undefined}
          onChange={(changed) => {
            onParams({ key: own(changed) })
          }}
        />
      </span>
    </>
  )
}

const keyText = (key: KeyState): string => (key.type === 'declared' ? keyName(key.key) : 'No key')

/** True when the tempo or the key is its own: following again is then a command. */
export const setsItsOwn = (params: GridParams): boolean => params.tempo.type === 'own' || params.key.type === 'own'
