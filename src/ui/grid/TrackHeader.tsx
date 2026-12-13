// The head of a row: the track's name, mute and solo, remove.

import type { Track } from '../../domain/grid.ts'
import { CommitText } from './commitInputs.tsx'

type TrackHeaderProps = {
  readonly track: Track
  readonly muted: boolean
  readonly soloed: boolean
  readonly onRename: (name: string) => void
  readonly onMute: () => void
  readonly onSolo: () => void
  readonly onRemove: () => void
}

export const TrackHeader = ({ track, muted, soloed, onRename, onMute, onSolo, onRemove }: TrackHeaderProps) => (
  <div class={`track-head${muted ? ' is-muted' : ''}`}>
    <CommitText class="input input--small input--name" label="Track name" value={track.name} onCommit={onRename} />
    <div class="track-head__mix">
      <button
        type="button"
        class="mix-button mix-button--mute"
        aria-pressed={muted}
        aria-label={`Mute ${track.name}`}
        title="Mute"
        onClick={onMute}
      >
        M
      </button>
      <button
        type="button"
        class="mix-button mix-button--solo"
        aria-pressed={soloed}
        aria-label={`Solo ${track.name}`}
        title="Solo"
        onClick={onSolo}
      >
        S
      </button>
      <button
        type="button"
        class="button button--icon track-head__remove"
        aria-label={`Remove ${track.name}`}
        title="Remove the track"
        onClick={onRemove}
      >
        ×
      </button>
    </div>
  </div>
)
