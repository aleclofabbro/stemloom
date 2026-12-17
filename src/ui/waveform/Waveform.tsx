// A clip's waveform, stretched to the box it is given: all of it, or only the
// stretch that plays. Grid cells reuse it.

import type { BrowserClips, DecodedClip } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'
import { useClip } from './useClip.ts'
import { waveformPath } from './waveformPath.ts'

type WaveformProps = {
  readonly audioId: AudioId
  readonly clips: BrowserClips
  readonly playing?: boolean
  /** Only what plays, from its first sound: this many seconds of it. All of the clip when left out. */
  readonly playedSeconds?: number
}

export const Waveform = ({ audioId, clips, playing = false, playedSeconds }: WaveformProps) => {
  const clip = useClip({ audioId, clips })
  switch (clip.type) {
    case 'loading':
      return <div class="waveform waveform--loading" aria-hidden="true" />
    case 'missing':
    case 'undecodable':
      return <div class="waveform waveform--broken">Audio unavailable</div>
    case 'decoded':
      return (
        <svg
          class={`waveform${playing ? ' waveform--playing' : ''}`}
          viewBox={viewBoxOf({ clip: clip.clip, playedSeconds })}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={waveformPath(clip.clip.peaks)} />
        </svg>
      )
  }
}

type ViewBoxInput = { readonly clip: DecodedClip; readonly playedSeconds: number | undefined }

// The peaks span the whole clip, one unit each: the box frames the slices that play.
const viewBoxOf = ({ clip: { peaks, buffer, audible }, playedSeconds }: ViewBoxInput): string => {
  const units = peaks.length
  if (playedSeconds === undefined || !(buffer.duration > 0)) return `0 0 ${String(units)} 2`
  const unitsPerSecond = units / buffer.duration
  const seconds = Math.min(playedSeconds, buffer.duration - audible.startSeconds)
  return `${String(audible.startSeconds * unitsPerSecond)} 0 ${String(Math.max(seconds, 0) * unitsPerSecond)} 2`
}
