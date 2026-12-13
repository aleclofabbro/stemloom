// One fragment in the library: its name, genre and origin, the strip that
// plays it (and drags into the grid, by its id), the button that takes it to
// the grid without dragging, and the metadata that can be corrected.

import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { BpmState } from '../../domain/bpm.ts'
import type { Fragment, FragmentMetadata, FragmentOrigin } from '../../domain/fragment.ts'
import type { KeyState } from '../../domain/key.ts'
import { RequestStatus } from '../create/RequestStatus.tsx'
import type { RequestState } from '../create/requestState.ts'
import { formatSeconds } from '../format.ts'
import { explainRenderSource } from '../messages.ts'
import { Waveform } from '../waveform/Waveform.tsx'
import { BpmControl, BpmCorrections } from './BpmControl.tsx'
import { startFragmentDrag } from './fragmentDrag.ts'
import { GenreControl } from './GenreControl.tsx'
import { KeyPicker } from './KeyPicker.tsx'
import { LoopToggle } from '../shell/LoopToggle.tsx'
import type { PreviewState } from './usePreview.ts'

/** Whether this fragment can be split now, and why not. */
export type StemsAction =
  | { readonly type: 'hidden' }
  | { readonly type: 'available'; readonly run: () => void }
  | { readonly type: 'unavailable'; readonly reason: string }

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
  /** Whether its preview goes round until stopped. */
  readonly looping: boolean
  readonly onToggleLoop: () => void
  readonly onCorrect: (metadata: FragmentMetadata) => void
  readonly toGrid: ToGridAction
  readonly stems: StemsAction
  readonly stemsRequest: RequestState
}

export const FragmentRow = ({
  fragment,
  clips,
  preview,
  onTogglePreview,
  looping,
  onToggleLoop,
  onCorrect,
  toGrid,
  stems,
  stemsRequest,
}: FragmentRowProps) => {
  const { metadata } = fragment
  const previewHere = preview.type !== 'stopped' && preview.fragmentId === fragment.id ? preview.type : 'stopped'
  const correct = (bpm: BpmState) => {
    onCorrect({ ...metadata, bpm })
  }
  return (
    <li
      class={`fragment${previewHere === 'stopped' ? '' : ' is-previewing'}${toGrid.type === 'picked' ? ' is-picked' : ''}`}
      draggable
      onDragStart={(event) => {
        if (event.dataTransfer !== null) startFragmentDrag({ data: event.dataTransfer, fragment })
      }}
    >
      <div class="fragment__title">
        <span class="fragment__name" title={fragment.name}>
          {fragment.name}
        </span>
        <GenreControl
          genre={metadata.genre}
          label={`Genre of ${fragment.name}`}
          onChange={(genre) => {
            onCorrect({ ...metadata, genre })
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
        <Waveform audioId={fragment.audio.id} clips={clips} playing={previewHere === 'playing'} />
        <ToGridButton name={fragment.name} toGrid={toGrid} />
      </div>
      <div class="fragment__foot">
        <div class="fragment__meta numeric">
          <BpmControl bpm={metadata.bpm} onChange={correct} />
          <KeyPicker
            value={metadata.key}
            label={`Key of ${fragment.name}`}
            noneText="Key?"
            size="inline"
            onChange={(key: KeyState) => {
              onCorrect({ ...metadata, key })
            }}
          />
          {/* Before the figures: where the line runs out of room, whole figures go, never half an instrument. */}
          {metadata.instrument === undefined ? null : <span class="chip">{metadata.instrument}</span>}
          {metadata.bars === undefined ? null : (
            <span class="meta">
              {metadata.bars} {metadata.bars === 1 ? 'bar' : 'bars'}
            </span>
          )}
          <span class="meta">{formatSeconds(fragment.audio.audibleSeconds)}</span>
        </div>
        {/* Secondary: shown when the row is pointed at or holds the focus. */}
        <div class="fragment__actions">
          <BpmCorrections bpm={metadata.bpm} onChange={correct} />
          <StemsButton name={fragment.name} stems={stems} running={stemsRequest.type === 'running'} />
        </div>
      </div>
      <RequestStatus state={stemsRequest} runningText="Splitting into stems…" />
    </li>
  )
}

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

type StemsButtonProps = { readonly name: string; readonly stems: StemsAction; readonly running: boolean }

const StemsButton = ({ name, stems, running }: StemsButtonProps) => {
  if (stems.type === 'hidden') return null
  return (
    <button
      type="button"
      class="button button--tonal button--small"
      aria-label={`Split ${name} into stems`}
      title={stems.type === 'available' ? 'Split into stems: one fragment per part' : stems.reason}
      disabled={stems.type === 'unavailable' || running}
      onClick={stems.type === 'available' ? stems.run : undefined}
    >
      Stems
    </button>
  )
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
