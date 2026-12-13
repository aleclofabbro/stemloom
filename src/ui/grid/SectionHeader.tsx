// The head of a column: the section's name, its bars, tempo and key (each
// loop below is stretched and transposed to them), its own play, and a menu
// for what is done seldom: export, remove.

import { sectionLimits, type Section, type SectionParams } from '../../domain/grid.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { LoopToggle } from '../shell/LoopToggle.tsx'
import { Menu } from '../shell/Menu.tsx'
import { CommitNumber, CommitText } from './commitInputs.tsx'
import { sectionColumnAttribute } from './sectionsInView.ts'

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
    <div class={`section-head${idle ? '' : ' is-active'}`} {...{ [sectionColumnAttribute]: section.id }}>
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
      <Menu
        label={`More for ${name}`}
        items={[
          {
            label: 'Export WAV',
            title: playable ? 'This section alone, as you hear it' : 'Nothing to export yet: put a loop in a cell.',
            disabled: !playable || exporting,
            onSelect: onExport,
          },
          { label: 'Remove section', onSelect: onRemove },
        ]}
      />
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
