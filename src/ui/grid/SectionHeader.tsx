// The head of a column: the section's name, its bars, tempo and key (each
// loop below is stretched and transposed to them), and its own play, export
// and remove.

import { sectionLimits, type Section, type SectionParams } from '../../domain/grid.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { LoopToggle } from '../shell/LoopToggle.tsx'
import { CommitNumber, CommitText } from './commitInputs.tsx'

/** Whether this section is being played on its own. */
export type SectionActivity = 'idle' | 'rendering' | 'playing'

type SectionHeaderProps = {
  readonly section: Section
  readonly activity: SectionActivity
  /** False when no cell of the section has a loop to play. */
  readonly playable: boolean
  /** An export is under way: one at a time. */
  readonly exporting: boolean
  /** Whether its own play goes round until stopped. */
  readonly looping: boolean
  readonly onToggleLoop: () => void
  readonly onParams: (params: SectionParams) => void
  readonly onRemove: () => void
  readonly onPlay: () => void
  readonly onStop: () => void
  readonly onExport: () => void
}

export const SectionHeader = ({
  section,
  activity,
  playable,
  exporting,
  looping,
  onToggleLoop,
  onParams,
  onRemove,
  onPlay,
  onStop,
  onExport,
}: SectionHeaderProps) => {
  const { name, bars, tempo, key } = section
  const params: SectionParams = { name, bars, tempo, key }
  const idle = activity === 'idle'
  return (
    <div class={`section-head${idle ? '' : ' is-active'}`}>
      <span class="section-head__transport">
        <button
          type="button"
          class={`play-button play-button--small${idle ? '' : ' is-playing'}`}
          aria-label={idle ? `Play ${name}` : `Stop ${name}`}
          disabled={idle && !playable}
          onClick={idle ? onPlay : onStop}
        >
          <span class={iconFor(activity)} aria-hidden="true" />
        </button>
        <LoopToggle looping={looping} name={name} onToggle={onToggleLoop} />
      </span>
      <CommitText
        class="input input--inline input--name"
        label="Section name"
        value={name}
        onCommit={(renamed) => {
          onParams({ ...params, name: renamed })
        }}
      />
      {/* Secondary: shown when the header is pointed at or holds the focus. */}
      <div class="section-head__actions">
        <button
          type="button"
          class="button button--icon"
          aria-label={`Export ${name} as WAV`}
          title="Export this section as WAV"
          disabled={!playable || exporting}
          onClick={onExport}
        >
          WAV
        </button>
        <button type="button" class="button button--icon" aria-label={`Remove ${name}`} title="Remove the section" onClick={onRemove}>
          ×
        </button>
      </div>
      <div class="section-head__params numeric">
        <label class="param">
          <CommitNumber
            label="Bars"
            value={bars}
            min={sectionLimits.bars.min}
            max={sectionLimits.bars.max}
            step={1}
            onCommit={(changed) => {
              onParams({ ...params, bars: changed })
            }}
          />
          <span class="param__unit">bars</span>
        </label>
        <label class="param">
          <CommitNumber
            label="Tempo in BPM"
            value={tempo.bpm}
            min={sectionLimits.bpm.min}
            max={sectionLimits.bpm.max}
            step={1}
            onCommit={(bpm) => {
              onParams({ ...params, tempo: { bpm } })
            }}
          />
          <span class="param__unit">BPM</span>
        </label>
        <KeyPicker
          value={key}
          label="Section key"
          noneText="No key"
          size="inline"
          onChange={(changed) => {
            onParams({ ...params, key: changed })
          }}
        />
      </div>
    </div>
  )
}

const iconFor = (activity: SectionActivity): string => {
  switch (activity) {
    case 'idle':
      return 'icon-play'
    case 'rendering':
      return 'spinner'
    case 'playing':
      return 'icon-stop'
  }
}
