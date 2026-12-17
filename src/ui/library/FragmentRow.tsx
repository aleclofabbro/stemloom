// One fragment in the library: its name, genre and origin, the strip that
// plays it (and drags into the grid, by its id), the button that takes it to
// the grid without dragging, the metadata that can be corrected, its tags, and
// the tags and name the generator proposes for a section it made.
// Behind its menu: tags, rename, split into stems, delete; each opens in the
// row itself.

import { useEffect, useRef, useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import { commonTime, sameMeter } from '../../domain/bars.ts'
import { barsOfFragment, meterPatch, tempoPatch, type Fragment, type FragmentOrigin, type MetadataPatch } from '../../domain/fragment.ts'
import type { StemVariant } from '../../domain/generation.ts'
import { pitchOf } from '../../domain/instrument.ts'
import { keyStateOf, type KeyState } from '../../domain/key.ts'
import { declaredIfAny, valueOf, type Known } from '../../domain/known.ts'
import { ownTimingOf } from '../../domain/timing.ts'
import { timingFixesOf, timingFixPatch } from '../../domain/timingFixes.ts'
import { noClipTweak, type ClipTweak } from '../../domain/tweak.ts'
import { RequestStatus } from '../create/RequestStatus.tsx'
import type { RequestState } from '../create/requestState.ts'
import { formatGain, formatSeconds } from '../format.ts'
import { explainRenderSource } from '../messages.ts'
import { SeekableWaveform } from '../waveform/SeekableWaveform.tsx'
import { BpmControl, BpmCorrections } from './BpmControl.tsx'
import { startFragmentDrag } from './fragmentDrag.ts'
import { GenreControl } from './GenreControl.tsx'
import { KeyPicker } from './KeyPicker.tsx'
import { BarsControl, EstimateMark, InstrumentControl, MeterPicker } from './MetadataFields.tsx'
import { provenanceOf } from './provenance.ts'
import { TimingChip, TimingChoices } from './TimingChoices.tsx'
import { LoopToggle } from '../shell/LoopToggle.tsx'
import { Menu, type MenuItem } from '../shell/Menu.tsx'
import type { PreviewState } from './usePreview.ts'
import type { TagChange } from '../../domain/tags.ts'
import { TagEditor, TagLine, type TagContext } from './TagControls.tsx'
import { GeneratorProposals } from './GeneratorProposals.tsx'
import { ClipTweakPanel } from '../tweak/TweakPanels.tsx'

/** Whether this fragment can be split now, and why not. */
export type StemsAction =
  | { readonly type: 'hidden' }
  /** `spends` when the key is a real one: the split costs credits. */
  | { readonly type: 'available'; readonly spends: boolean; readonly run: (variant: StemVariant) => void }
  | { readonly type: 'unavailable'; readonly reason: string }

/** What opens in the row, below its line: one at a time. */
type RowPanel =
  | { readonly type: 'none' }
  | { readonly type: 'renaming' }
  /** The fragment plays in cells: deleting it empties them, so it is said first. */
  | { readonly type: 'confirming_removal' }
  | { readonly type: 'choosing_stems' }
  /** Its length is off its bars, or its tempo comes from them: what can be done about it. */
  | { readonly type: 'choosing_timing' }
  | { readonly type: 'tagging' }
  /** How it plays in every cell: its level, its formants. */
  | { readonly type: 'tweaking' }

const noPanel: RowPanel = { type: 'none' }

/** Whether rows are being picked, to act on several at once; and this one with them. */
export type RowSelection =
  | { readonly type: 'off' }
  | { readonly type: 'on'; readonly selected: boolean; readonly toggle: () => void }

/** How this fragment gets into the grid without being dragged, as things stand. */
export type ToGridAction =
  /** Nothing is being placed: the button picks this fragment up, for the cells pressed next. */
  | { readonly type: 'offer'; readonly pick: () => void }
  /** This fragment is the one picked up: the button puts it back. */
  | { readonly type: 'picked'; readonly putBack: () => void }
  /** A cell is waiting for a loop: the button gives it this one. `cell` names it, "Bass in Verse". */
  | { readonly type: 'wanted'; readonly cell: string; readonly give: () => void }

type FragmentRowProps = {
  readonly fragment: Fragment
  readonly clips: BrowserClips
  readonly preview: PreviewState
  readonly onTogglePreview: () => void
  /** Plays it from this point, in seconds of its audio. */
  readonly onSeekPreview: (seconds: number) => void
  /** Where the preview is in its audio, when it plays. */
  readonly previewPosition: () => number | undefined
  /** Whether its preview goes round until stopped. */
  readonly looping: boolean
  readonly onToggleLoop: () => void
  /** Only the fields that change. */
  readonly onDescribe: (patch: MetadataPatch) => void
  readonly onRename: (name: string) => void
  /** How it plays in every cell that holds it, changed: only what changes. */
  readonly onTweak: (patch: Partial<ClipTweak>) => void
  /** How many cells of the song play it, nested ones included. */
  readonly cellsPlaying: number
  readonly onRemove: () => void
  readonly toGrid: ToGridAction
  readonly stems: StemsAction
  readonly stemsRequest: RequestState
  readonly tagContext: TagContext
  readonly onChangeTags: (change: TagChange) => void
  readonly selection: RowSelection
}

export const FragmentRow = ({
  fragment,
  clips,
  preview,
  onTogglePreview,
  onSeekPreview,
  previewPosition,
  looping,
  onToggleLoop,
  onDescribe,
  onRename,
  onTweak,
  cellsPlaying,
  onRemove,
  toGrid,
  stems,
  stemsRequest,
  tagContext,
  onChangeTags,
  selection,
}: FragmentRowProps) => {
  const { metadata } = fragment
  const [panel, setPanel] = useState<RowPanel>(noPanel)
  const previewHere = preview.type !== 'stopped' && preview.fragmentId === fragment.id ? preview.type : 'stopped'
  // A new tempo changes the bars the audio lasts: both are corrected together.
  const correct = (bpm: Known<number>) => {
    onDescribe(tempoPatch({ fragment, bpm }))
  }
  const bars = barsOfFragment(fragment)
  const timing = ownTimingOf({ metadata, audibleSeconds: fragment.audio.audibleSeconds })
  const timingFixes = timingFixesOf(fragment)
  const unpitched = pitchOf(valueOf(metadata.instrument)) === 'unpitched'
  const meter = valueOf(metadata.meter)
  const meterInLine = meter !== undefined && !sameMeter({ a: meter, b: commonTime })
  const meterPicker = (
    <MeterPicker
      value={metadata.meter}
      label={`Meter of ${fragment.name}`}
      onChange={(picked) => {
        onDescribe(meterPatch({ fragment, meter: picked }))
      }}
    />
  )
  const closePanel = () => {
    setPanel(noPanel)
  }
  // What opens in the row comes into view, with the focus on its first control: the row may be the last of the list.
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    if (panel.type === 'none' || panel.type === 'renaming') return
    const opened = row.current?.querySelector<HTMLElement>('.fragment__panel')
    opened?.scrollIntoView({ block: 'nearest' })
    opened?.querySelector<HTMLElement>(panel.type === 'tagging' ? '.tag-field__input' : 'input, button')?.focus({ preventScroll: true })
  }, [panel.type])
  return (
    <li
      ref={row}
      class={`fragment${previewHere === 'stopped' ? '' : ' is-previewing'}${toGrid.type === 'picked' ? ' is-picked' : ''}${
        selection.type === 'on' && selection.selected ? ' is-selected' : ''
      }`}
      draggable
      onDragStart={(event) => {
        if (event.dataTransfer !== null) startFragmentDrag({ data: event.dataTransfer, fragment })
      }}
    >
      <div class="fragment__title">
        {selection.type === 'on' ? (
          <input
            type="checkbox"
            class="fragment__select"
            aria-label={`Select ${fragment.name}`}
            checked={selection.selected}
            onChange={selection.toggle}
          />
        ) : null}
        {panel.type === 'renaming' ? (
          <RenameField
            name={fragment.name}
            onDone={(name) => {
              closePanel()
              if (name !== undefined) onRename(name)
            }}
          />
        ) : (
          <span class="fragment__name" title={fragment.name}>
            {fragment.name}
          </span>
        )}
        <GenreControl
          genre={metadata.genre}
          label={`Genre of ${fragment.name}`}
          onChange={(genre) => {
            onDescribe({ genre })
          }}
        />
        <OriginBadge origin={fragment.origin} addedAt={fragment.addedAt} />
      </div>
      <div class="fragment__player">
        <button
          type="button"
          class={`play-button${previewHere === 'stopped' ? '' : ' is-playing'}`}
          aria-label={previewHere === 'stopped' ? `Play ${fragment.name}` : `Stop ${fragment.name}`}
          onClick={onTogglePreview}
        >
          <span class={previewHere === 'stopped' ? 'icon-play' : 'icon-stop'} aria-hidden="true" />
        </button>
        <LoopToggle looping={looping} name={fragment.name} onToggle={onToggleLoop} />
        <SeekableWaveform
          audioId={fragment.audio.id}
          clips={clips}
          playing={previewHere === 'playing'}
          positionSeconds={previewPosition}
          onSeek={onSeekPreview}
        />
        <ToGridButton name={fragment.name} toGrid={toGrid} />
      </div>
      <div class="fragment__foot">
        <div class="fragment__meta numeric">
          <BpmControl bpm={metadata.bpm} onChange={correct} />
          {/* Beside the tempo: a loop off its bars is the first thing to see in the line. */}
          <TimingChip
            timing={timing}
            fixes={timingFixes}
            open={panel.type === 'choosing_timing'}
            onToggle={() => {
              setPanel(panel.type === 'choosing_timing' ? noPanel : { type: 'choosing_timing' })
            }}
          />
          {/* Drums and percussion have no key to lack: never transposed, never flagged. */}
          <span class="field-inline">
            <EstimateMark known={metadata.key} />
            <KeyPicker
              value={keyStateOf(metadata.key)}
              label={`Key of ${fragment.name}`}
              noneText={unpitched ? 'No key' : 'Key?'}
              flagsNone={!unpitched}
              size="inline"
              title={`Key: ${provenanceOf(metadata.key)}`}
              onChange={(key: KeyState) => {
                onDescribe({ key: declaredIfAny({ value: key.type === 'declared' ? key.key : undefined, by: 'user' }) })
              }}
            />
          </span>
          <InstrumentControl
            value={metadata.instrument}
            label={`Instrument of ${fragment.name}`}
            onChange={(instrument) => {
              onDescribe({ instrument })
            }}
          />
          <BarsControl
            value={metadata.bars}
            fromLength={bars}
            label={`Bars of ${fragment.name}`}
            onChange={(declared) => {
              onDescribe({ bars: declared })
            }}
          />
          {/* A meter other than 4/4 is worth its room in the line; 4/4, said or read, is picked among the actions. */}
          {meterInLine ? meterPicker : null}
          <span class="meta">{formatSeconds(fragment.audio.audibleSeconds)}</span>
          {fragment.tweak === undefined ? null : (
            <button
              type="button"
              class="chip numeric"
              title="How it plays in every cell. Press to change it."
              onClick={() => {
                setPanel(panel.type === 'tweaking' ? noPanel : { type: 'tweaking' })
              }}
            >
              {clipTweakText(fragment.tweak)}
            </button>
          )}
        </div>
        {/* Secondary: shown when the row is pointed at or holds the focus. */}
        <div class="fragment__actions">
          {meterInLine ? null : meterPicker}
          <BpmCorrections bpm={metadata.bpm} onChange={correct} />
          <Menu
            label={`More for ${fragment.name}`}
            items={rowMenuItems({
              stems,
              running: stemsRequest.type === 'running',
              onRename: () => {
                setPanel({ type: 'renaming' })
              },
              onTags: () => {
                setPanel({ type: 'tagging' })
              },
              onTweak: () => {
                setPanel({ type: 'tweaking' })
              },
              onStems: () => {
                setPanel({ type: 'choosing_stems' })
              },
              onRemove: () => {
                if (cellsPlaying === 0) onRemove()
                else setPanel({ type: 'confirming_removal' })
              },
            })}
          />
        </div>
      </div>
      {fragment.tags.length > 0 ? (
        <TagLine
          name={fragment.name}
          tags={fragment.tags}
          colors={tagContext.colors}
          open={panel.type === 'tagging'}
          onToggle={() => {
            setPanel(panel.type === 'tagging' ? noPanel : { type: 'tagging' })
          }}
        />
      ) : null}
      <GeneratorProposals
        fragment={fragment}
        onTag={(tag) => {
          onChangeTags({ add: [tag], remove: [] })
        }}
        onName={onRename}
      />
      {panel.type === 'tagging' ? (
        <TagEditor name={fragment.name} tags={fragment.tags} context={tagContext} onChange={onChangeTags} onClose={closePanel} />
      ) : null}
      {panel.type === 'tweaking' ? (
        <ClipTweakPanel name={fragment.name} tweak={fragment.tweak ?? noClipTweak} onChange={onTweak} onClose={closePanel} />
      ) : null}
      {panel.type === 'confirming_removal' ? (
        <RemovalQuestion
          name={fragment.name}
          cells={cellsPlaying}
          onRemove={() => {
            closePanel()
            onRemove()
          }}
          onKeep={closePanel}
        />
      ) : null}
      {panel.type === 'choosing_stems' && stems.type === 'available' ? (
        <StemsChoice
          name={fragment.name}
          spends={stems.spends}
          onSplit={(variant) => {
            closePanel()
            stems.run(variant)
          }}
          onCancel={closePanel}
        />
      ) : null}
      {panel.type === 'choosing_timing' ? (
        <TimingChoices
          name={fragment.name}
          timing={timing}
          fixes={timingFixes}
          onFix={(fix) => {
            closePanel()
            onDescribe(timingFixPatch({ fragment, fix }))
          }}
          onClose={closePanel}
        />
      ) : null}
      <RequestStatus state={stemsRequest} runningText="Splitting into stems…" />
    </li>
  )
}

type RowMenuInput = {
  readonly stems: StemsAction
  readonly running: boolean
  readonly onRename: () => void
  readonly onTags: () => void
  readonly onTweak: () => void
  readonly onStems: () => void
  readonly onRemove: () => void
}

const rowMenuItems = ({ stems, running, onRename, onTags, onTweak, onStems, onRemove }: RowMenuInput): readonly MenuItem[] => [
  { label: 'Tags…', title: 'Put tags on it, take them off, pick their colours', onSelect: onTags },
  { label: 'Tweak…', title: 'Its level and formants, in every cell that holds it', onSelect: onTweak },
  { label: 'Rename', onSelect: onRename },
  ...(stems.type === 'hidden'
    ? []
    : [
        {
          label: 'Split into stems…',
          title: stems.type === 'available' ? 'Vocals + instrumental, or six parts: one fragment per part' : stems.reason,
          disabled: stems.type === 'unavailable' || running,
          onSelect: onStems,
        },
      ]),
  { label: 'Delete', title: 'Out of the library, and out of the cells that play it. Undo brings it back.', onSelect: onRemove },
]

type RenameFieldProps = {
  readonly name: string
  /** The new name, or undefined when nothing changes: blank, the same, or Escape. */
  readonly onDone: (name: string | undefined) => void
}

const RenameField = ({ name, onDone }: RenameFieldProps) => {
  // Done once: Enter or Escape closes the field, and the blur of its leaving
  // the page must not rename again (nor rename after an Escape).
  const finished = useRef(false)
  const done = (typed: string) => {
    if (finished.current) return
    finished.current = true
    const trimmed = typed.trim()
    onDone(trimmed === '' || trimmed === name ? undefined : trimmed)
  }
  return (
    <input
      class="input input--small fragment__rename"
      type="text"
      aria-label={`New name for ${name}`}
      defaultValue={name}
      ref={(input) => {
        if (input !== null && document.activeElement !== input) input.select()
      }}
      onBlur={(event) => {
        done(event.currentTarget.value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') done(event.currentTarget.value)
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (finished.current) return
        finished.current = true
        onDone(undefined)
      }}
    />
  )
}

type RemovalQuestionProps = {
  readonly name: string
  readonly cells: number
  readonly onRemove: () => void
  readonly onKeep: () => void
}

const RemovalQuestion = ({ name, cells, onRemove, onKeep }: RemovalQuestionProps) => (
  <div class="fragment__panel hint hint--warning" role="alert">
    <span>
      “{name}” plays in {cells} {cells === 1 ? 'cell' : 'cells'} of the song: deleting it empties {cells === 1 ? 'it' : 'them'}. Undo
      brings both back.
    </span>
    <span class="fragment__panel-actions">
      <button type="button" class="button button--tonal button--small" onClick={onKeep}>
        Keep it
      </button>
      <button type="button" class="button button--soft button--small" onClick={onRemove}>
        Delete
      </button>
    </span>
  </div>
)

type StemsChoiceProps = {
  readonly name: string
  readonly spends: boolean
  readonly onSplit: (variant: StemVariant) => void
  readonly onCancel: () => void
}

/** Which separation, said with what it gives back, before anything is spent. */
const StemsChoice = ({ name, spends, onSplit, onCancel }: StemsChoiceProps) => {
  const [variant, setVariant] = useState<StemVariant>('two_stems_v1')
  return (
    <form
      class="fragment__panel stems-choice"
      aria-label={`Split ${name} into stems`}
      onSubmit={(event) => {
        event.preventDefault()
        onSplit(variant)
      }}
    >
      <fieldset class="stems-choice__options">
        <legend class="field__label">Stems</legend>
        {stemVariants.map(({ value, label, detail }) => (
          <label key={value} class="check">
            <input
              type="radio"
              name={`stems-${name}`}
              checked={variant === value}
              onChange={() => {
                setVariant(value)
              }}
            />
            <span>
              {label} <span class="meta">{detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {variant === 'two_stems_v1' ? (
        <p class="hint">On music without vocals, the instrumental comes back nearly the same as this, and the vocals silent.</p>
      ) : null}
      <p class="hint">{spends ? 'Spends credits of your ElevenLabs key.' : 'The fake generator spends nothing.'}</p>
      <span class="fragment__panel-actions">
        <button type="button" class="button button--tonal button--small" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" class="button button--soft button--small">
          Split
        </button>
      </span>
    </form>
  )
}

const stemVariants: readonly { readonly value: StemVariant; readonly label: string; readonly detail: string }[] = [
  { value: 'two_stems_v1', label: 'Vocals + instrumental', detail: '2 stems' },
  { value: 'six_stems_v1', label: 'Six parts', detail: 'vocals, drums, bass, guitar, piano, other' },
]

type ToGridButtonProps = { readonly name: string; readonly toGrid: ToGridAction }

const ToGridButton = ({ name, toGrid }: ToGridButtonProps) => {
  switch (toGrid.type) {
    case 'offer':
      return (
        <button
          type="button"
          class="button button--tonal button--small fragment__to-grid"
          aria-label={`Put ${name} in the grid`}
          title="Pick this loop up, then press the cells it goes in. Or drag it there."
          onClick={toGrid.pick}
        >
          To grid
        </button>
      )
    case 'picked':
      return (
        <button
          type="button"
          class="button button--soft button--small fragment__to-grid"
          aria-pressed="true"
          aria-label={`Stop placing ${name}`}
          title="Picked up: press the cells it goes in, or here to put it back"
          onClick={toGrid.putBack}
        >
          Placing
        </button>
      )
    case 'wanted':
      return (
        <button
          type="button"
          class="button button--soft button--small fragment__to-grid"
          aria-label={`Put ${name} in ${toGrid.cell}`}
          title={`Put it in ${toGrid.cell}`}
          onClick={toGrid.give}
        >
          Use
        </button>
      )
  }
}

const originLabels: Readonly<Record<FragmentOrigin['type'], string>> = {
  imported: 'Imported',
  generated_loop: 'Loop',
  generated_section: 'Section',
  demo: 'Demo',
  stem_of: 'Stem',
  rendered_song: 'Render',
}

type OriginBadgeProps = { readonly origin: FragmentOrigin; readonly addedAt: string }

const OriginBadge = ({ origin, addedAt }: OriginBadgeProps) => (
  <span class={`badge badge--${origin.type}`} title={originTitle({ origin, addedAt })}>
    {originLabels[origin.type]}
  </span>
)

const originTitle = ({ origin, addedAt }: OriginBadgeProps): string => {
  switch (origin.type) {
    case 'imported':
      return `Imported from ${origin.fileName}`
    case 'generated_loop':
      return `Sound Effects loop: ${origin.brief}`
    case 'generated_section':
      return `Music section: ${origin.prompt}`
    case 'demo':
      return 'A demo loop, synthesised in this browser by stemloom: a stand-in until you bring your own'
    case 'stem_of':
      return `The ${origin.stemName} stem of another fragment`
    case 'rendered_song':
      return explainRenderSource({ source: origin, at: addedAt })
  }
}

// "−3 dB · formants": what the clip changes, in the row's figures.
const clipTweakText = (tweak: ClipTweak): string =>
  [tweak.gainDb === 0 ? undefined : formatGain(tweak.gainDb), tweak.formants ? 'formants' : undefined]
    .filter((part) => part !== undefined)
    .join(' · ')
