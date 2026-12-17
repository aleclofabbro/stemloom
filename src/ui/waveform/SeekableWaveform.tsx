// A clip's waveform that shows where it plays and takes shift+click to play
// from elsewhere: the library's rows and the rendered song use it. The line
// reads the player at every frame, as the grid's playhead does.

import { useRef } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'
import { fractionAcross, isSeekClick, keepSelectionOnSeek, seekHint } from '../shell/seekGesture.ts'
import { useAnimationFrame } from '../shell/useAnimationFrame.ts'
import { useClip } from './useClip.ts'
import { Waveform } from './Waveform.tsx'

type SeekableWaveformProps = {
  readonly audioId: AudioId
  readonly clips: BrowserClips
  /** Whether this clip is the one that plays. */
  readonly playing: boolean
  /** Where it is in the clip, in seconds; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
  /** Play from this point of the clip, in seconds. */
  readonly onSeek: (seconds: number) => void
}

export const SeekableWaveform = ({ audioId, clips, playing, positionSeconds, onSeek }: SeekableWaveformProps) => {
  const clip = useClip({ audioId, clips })
  const duration = clip.type === 'decoded' ? clip.clip.buffer.duration : 0
  const line = useRef<HTMLSpanElement>(null)
  useAnimationFrame({
    active: playing && duration > 0,
    draw: () => {
      const seconds = positionSeconds()
      if (line.current === null) return
      line.current.hidden = seconds === undefined
      if (seconds !== undefined) line.current.style.left = `${String(Math.min(1, seconds / duration) * 100)}%`
    },
  })
  return (
    <div
      class="seekable-waveform"
      title={duration > 0 ? seekHint : undefined}
      onMouseDown={keepSelectionOnSeek}
      onClick={(event) => {
        if (!isSeekClick(event) || duration <= 0) return
        event.preventDefault()
        onSeek(fractionAcross({ element: event.currentTarget, clientX: event.clientX }) * duration)
      }}
    >
      <Waveform audioId={audioId} clips={clips} playing={playing} />
      {playing ? <span ref={line} class="seekable-waveform__line" hidden aria-hidden="true" /> : null}
    </div>
  )
}
