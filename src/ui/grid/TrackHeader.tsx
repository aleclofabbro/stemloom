// The head of a row: the track's name, mute and solo, its volume, remove.

import { fullVolume, volumeLimits, type Track } from '../../domain/grid.ts'
import { CommitText } from './commitInputs.tsx'

type TrackHeaderProps = {
  readonly track: Track
  /** The class of its thread colour. */
  readonly thread: string
  readonly muted: boolean
  readonly soloed: boolean
  /** Not heard: muted, or left out by a solo elsewhere. */
  readonly silenced: boolean
  readonly onRename: (name: string) => void
  readonly onMute: () => void
  readonly onSolo: () => void
  /** While the volume is dragged. */
  readonly onVolumeDraft: (volume: number) => void
  /** When it is let go. */
  readonly onVolume: (volume: number) => void
  readonly onRemove: () => void
}

export const TrackHeader = ({
  track,
  thread,
  muted,
  soloed,
  silenced,
  onRename,
  onMute,
  onSolo,
  onVolumeDraft,
  onVolume,
  onRemove,
}: TrackHeaderProps) => (
  <div class={`track-head ${thread}${silenced ? ' is-silenced' : ''}`}>
    <CommitText class="input input--inline input--name" label="Track name" value={track.name} onCommit={onRename} />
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
      <VolumeSlider name={track.name} volume={track.volume ?? fullVolume} onDraft={onVolumeDraft} onCommit={onVolume} />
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

type VolumeSliderProps = {
  readonly name: string
  readonly volume: number
  readonly onDraft: (volume: number) => void
  readonly onCommit: (volume: number) => void
}

const VolumeSlider = ({ name, volume, onDraft, onCommit }: VolumeSliderProps) => (
  <input
    class="volume-slider"
    type="range"
    min={volumeLimits.min}
    max={volumeLimits.max}
    step="1"
    value={volume}
    aria-label={`Volume of ${name}`}
    aria-valuetext={decibelsText(volume)}
    title={`Volume ${decibelsText(volume)}`}
    onInput={(event) => {
      onDraft(Number(event.currentTarget.value))
    }}
    onChange={(event) => {
      onCommit(Number(event.currentTarget.value))
    }}
  />
)

const decibelsText = (volume: number): string => (volume === 0 ? '0 dB' : `${String(volume).replace('-', '−')} dB`)
