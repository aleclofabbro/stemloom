// A clip's waveform, stretched to the box it is given. Grid cells reuse it.

import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'
import { useClip } from './useClip.ts'
import { waveformPath } from './waveformPath.ts'

type WaveformProps = {
  readonly audioId: AudioId
  readonly clips: BrowserClips
  readonly playing?: boolean
}

export const Waveform = ({ audioId, clips, playing = false }: WaveformProps) => {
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
          viewBox={`0 0 ${String(clip.clip.peaks.length)} 2`}
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={waveformPath(clip.clip.peaks)} />
        </svg>
      )
  }
}
