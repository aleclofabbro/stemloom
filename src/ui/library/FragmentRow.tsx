// One fragment in the library: play, name, origin, waveform, and the metadata
// that can be corrected. It drags into the grid by its id.

import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { BpmState } from '../../domain/bpm.ts'
import type { Fragment, FragmentMetadata, FragmentOrigin } from '../../domain/fragment.ts'
import type { KeyState } from '../../domain/key.ts'
import { RequestStatus } from '../create/RequestStatus.tsx'
import type { RequestState } from '../create/requestState.ts'
import { formatSeconds } from '../format.ts'
import { Waveform } from '../waveform/Waveform.tsx'
import { BpmControl } from './BpmControl.tsx'
import { startFragmentDrag } from './fragmentDrag.ts'
import { KeyPicker } from './KeyPicker.tsx'
import type { PreviewState } from './usePreview.ts'

/** Whether this fragment can be split now, and why not. */
export type StemsAction =
  | { readonly type: 'hidden' }
  | { readonly type: 'available'; readonly run: () => void }
  | { readonly type: 'unavailable'; readonly reason: string }

type FragmentRowProps = {
  readonly fragment: Fragment
  readonly clips: BrowserClips
  readonly preview: PreviewState
  readonly onTogglePreview: () => void
  readonly onCorrect: (metadata: FragmentMetadata) => void
  readonly stems: StemsAction
  readonly stemsRequest: RequestState
}

export const FragmentRow = ({
  fragment,
  clips,
  preview,
  onTogglePreview,
  onCorrect,
  stems,
  stemsRequest,
}: FragmentRowProps) => {
  const { metadata } = fragment
  const previewHere = preview.type !== 'stopped' && preview.fragmentId === fragment.id ? preview.type : 'stopped'
  return (
    <li
      class="fragment"
      draggable
      onDragStart={(event) => {
        if (event.dataTransfer !== null) startFragmentDrag({ data: event.dataTransfer, fragment })
      }}
    >
      <button
        type="button"
        class={`play-button${previewHere === 'stopped' ? '' : ' is-playing'}`}
        aria-label={previewHere === 'stopped' ? `Play ${fragment.name}` : `Stop ${fragment.name}`}
        onClick={onTogglePreview}
      >
        <span class={previewHere === 'stopped' ? 'icon-play' : 'icon-stop'} aria-hidden="true" />
      </button>
      <div class="fragment__body">
        <div class="fragment__title">
          <span class="fragment__name" title={fragment.name}>
            {fragment.name}
          </span>
          <OriginBadge origin={fragment.origin} />
        </div>
        <Waveform audioId={fragment.audio.id} clips={clips} playing={previewHere === 'playing'} />
        <div class="fragment__meta">
          <BpmControl
            bpm={metadata.bpm}
            onChange={(bpm: BpmState) => {
              onCorrect({ ...metadata, bpm })
            }}
          />
          <KeyPicker
            value={metadata.key}
            label="Key"
            noneText="Key?"
            onChange={(key: KeyState) => {
              onCorrect({ ...metadata, key })
            }}
          />
          {metadata.bars === undefined ? null : (
            <span class="meta numeric">
              {metadata.bars} {metadata.bars === 1 ? 'bar' : 'bars'}
            </span>
          )}
          <span class="meta numeric">{formatSeconds(fragment.audio.audibleSeconds)}</span>
          {metadata.instrument === undefined ? null : <span class="chip">{metadata.instrument}</span>}
          <StemsButton stems={stems} running={stemsRequest.type === 'running'} />
        </div>
        <RequestStatus state={stemsRequest} runningText="Splitting into stems…" />
      </div>
    </li>
  )
}

const StemsButton = ({ stems, running }: { readonly stems: StemsAction; readonly running: boolean }) => {
  switch (stems.type) {
    case 'hidden':
      return null
    case 'available':
      return (
        <button type="button" class="button button--ghost button--small fragment__stems" disabled={running} onClick={stems.run}>
          Split stems
        </button>
      )
    case 'unavailable':
      return (
        <button type="button" class="button button--ghost button--small fragment__stems" disabled title={stems.reason}>
          Split stems
        </button>
      )
  }
}

const originLabels: Readonly<Record<FragmentOrigin['type'], string>> = {
  imported: 'Imported',
  generated_loop: 'Loop',
  generated_section: 'Section',
  stem_of: 'Stem',
}

const OriginBadge = ({ origin }: { readonly origin: FragmentOrigin }) => (
  <span class={`badge badge--${origin.type}`} title={originTitle(origin)}>
    {originLabels[origin.type]}
  </span>
)

const originTitle = (origin: FragmentOrigin): string => {
  switch (origin.type) {
    case 'imported':
      return `Imported from ${origin.fileName}`
    case 'generated_loop':
      return `Sound Effects loop: ${origin.brief}`
    case 'generated_section':
      return `Music section: ${origin.prompt}`
    case 'stem_of':
      return `The ${origin.stemName} stem of another fragment`
  }
}
