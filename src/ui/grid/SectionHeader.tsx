// The head of a column: the section's name, its bars, tempo and key (each
// loop below is stretched and transposed to them), its own play, how many
// times it plays in the song when that is more than once, and a menu for what
// is done seldom: duplicate, repeat, move, export, remove.

import { own, repeatLimits, repeatOf, sectionLimits, tempoAndKeyOf, type Section, type SectionParams, type TempoAndKey } from '../../domain/grid.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'
import { LoopToggle } from '../shell/LoopToggle.tsx'
import { Menu, type MenuItem } from '../shell/Menu.tsx'
import { CommitNumber, CommitText } from './commitInputs.tsx'
import { sectionColumnAttribute } from './sectionsInView.ts'

/** Whether this section is being played on its own. */
export type SectionActivity = 'idle' | 'rendering' | 'playing'

/** Where the section is in the row, from 0, and how long the row is. */
export type SectionPlace = { readonly index: number; readonly count: number }

type SectionHeaderProps = {
  readonly section: Section
  /** The tempo and key of its grid: what it plays in where it has none of its own. */
  readonly follows: TempoAndKey
  readonly place: SectionPlace
  readonly activity: SectionActivity
  /** False when no cell of the section has a loop to play. */
  readonly playable: boolean
  /** An export is under way: one at a time. */
  readonly exporting: boolean
  /** Whether its own play goes round until stopped. */
  readonly looping: boolean
  readonly onToggleLoop: () => void
  /** Only what changed: two quick changes in a row each keep the other. */
  readonly onParams: (params: Partial<SectionParams>) => void
  /** How many times in a row it plays in the song. */
  readonly onRepeat: (repeat: number) => void
  /** A copy of its own, right after it. */
  readonly onDuplicate: () => void
  /** To another place in the row, counted from 0. */
  readonly onMove: (index: number) => void
  readonly onRemove: () => void
  readonly onPlay: () => void
  readonly onStop: () => void
  readonly onExport: () => void
}

export const SectionHeader = ({
  section,
  follows,
  place,
  activity,
  playable,
  exporting,
  looping,
  onToggleLoop,
  onParams,
  onRepeat,
  onDuplicate,
  onMove,
  onRemove,
  onPlay,
  onStop,
  onExport,
}: SectionHeaderProps) => {
  const { name, bars } = section
  const { tempo, key } = tempoAndKeyOf({ params: section, within: follows })
  const idle = activity === 'idle'
  const repeat = repeatOf(section)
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
          onParams({ name: renamed })
        }}
      />
      <span class="section-head__end">
        {repeat === 1 ? null : (
          <label class="param param--repeat" title="Plays this many times in a row in the song: one section to edit">
            <span class="param__unit">×</span>
            <CommitNumber
              label={`Times ${name} plays in a row`}
              value={repeat}
              min={repeatLimits.min}
              max={repeatLimits.max}
              step={1}
              onCommit={onRepeat}
            />
          </label>
        )}
        <Menu
          label={`More for ${name}`}
          items={[
            { label: 'Duplicate', title: 'A copy of its own, right after this one', onSelect: onDuplicate },
            ...repeatItems({ repeat, onRepeat }),
            ...moveItems({ place, onMove }),
            {
              label: 'Export WAV',
              title: playable ? 'This section alone, once through, as you hear it' : 'Nothing to export yet: put a loop in a cell.',
              disabled: !playable || exporting,
              onSelect: onExport,
            },
            { label: 'Remove section', onSelect: onRemove },
          ]}
        />
      </span>
      <div class="section-head__params numeric">
        <label class="param">
          <CommitNumber
            label="Bars"
            value={bars}
            min={sectionLimits.bars.min}
            max={sectionLimits.bars.max}
            step={1}
            onCommit={(changed) => {
              onParams({ bars: changed })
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
              onParams({ tempo: own({ bpm }) })
            }}
          />
          <span class="param__unit">BPM</span>
        </label>
        <KeyPicker
          value={key}
          label={`Key of ${name}`}
          noneText="No key"
          size="inline"
          onChange={(changed) => {
            onParams({ key: own(changed) })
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

type RepeatItemsInput = { readonly repeat: number; readonly onRepeat: (repeat: number) => void }

// One more pass, one fewer: the count itself shows in the head once it is past one, and can be typed there.
const repeatItems = ({ repeat, onRepeat }: RepeatItemsInput): readonly MenuItem[] => [
  {
    label: `Repeat ×${String(repeat + 1)}`,
    title: 'Plays once more in a row in the song: still one section to edit',
    disabled: repeat >= repeatLimits.max,
    onSelect: () => {
      onRepeat(repeat + 1)
    },
  },
  ...(repeat === 1
    ? []
    : [
        {
          label: repeat === 2 ? 'Play once' : `Repeat ×${String(repeat - 1)}`,
          onSelect: () => {
            onRepeat(repeat - 1)
          },
        },
      ]),
]

type MoveItemsInput = { readonly place: SectionPlace; readonly onMove: (index: number) => void }

const moveItems = ({ place: { index, count }, onMove }: MoveItemsInput): readonly MenuItem[] => [
  {
    label: 'Move left',
    disabled: index === 0,
    onSelect: () => {
      onMove(index - 1)
    },
  },
  {
    label: 'Move right',
    disabled: index >= count - 1,
    onSelect: () => {
      onMove(index + 1)
    },
  },
]
