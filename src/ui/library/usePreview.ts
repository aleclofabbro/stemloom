// Listening to the library, one fragment at a time, through the app's one
// transport: a preview stops the song, and the song a preview. Shift+click on
// a waveform plays from there: the preview that plays jumps, another starts.

import { useMemo, useRef, useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { DecodedClip } from '../../adapters/audio/browserClips.ts'
import { createPreviewPlayer, type LoopSpan } from '../../adapters/audio/previewPlayer.ts'
import type { Fragment, FragmentId } from '../../domain/fragment.ts'
import { useStarter, useTransport } from '../shell/transport.ts'

export type PreviewState =
  | { readonly type: 'stopped' }
  | { readonly type: 'loading'; readonly fragmentId: FragmentId }
  | { readonly type: 'playing'; readonly fragmentId: FragmentId }

export type Preview = {
  readonly state: PreviewState
  readonly toggle: (fragment: Fragment) => void
  /** The fragments whose preview goes round until stopped. */
  readonly looped: ReadonlySet<FragmentId>
  readonly toggleLoop: (fragmentId: FragmentId) => void
  /** Plays the fragment from this point, in seconds of its audio. */
  readonly seek: (fragment: Fragment, seconds: number) => void
  /** Where the preview is in its fragment's audio; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

export type UsePreviewInput = {
  readonly clips: BrowserClips
  /** The library: the space bar plays its last fragment again, if it is still there. */
  readonly library: readonly Fragment[]
}

export const usePreview = ({ clips, library }: UsePreviewInput): Preview => {
  const player = useMemo(createPreviewPlayer, [])
  const transport = useTransport()
  const [state, setState] = useState<PreviewState>({ type: 'stopped' })
  const [looped, setLooped] = useState<ReadonlySet<FragmentId>>(new Set())
  // The span of the clip playing: where its loop goes when it is switched on.
  const playingSpan = useRef<LoopSpan | undefined>(undefined)
  // The last fragment asked for: a slow decode must not start after another was chosen.
  const latest = useRef<FragmentId | undefined>(undefined)
  const release = useRef((): void => undefined)

  const stop = () => {
    latest.current = undefined
    player.stop()
    setState({ type: 'stopped' })
    release.current()
  }

  const play = async (fragment: Fragment, fromSeconds?: number) => {
    // First: stopping what played (this preview included) clears the fragment asked for.
    release.current = transport.begin({ scope: { type: 'clip', fragmentId: fragment.id }, stop })
    latest.current = fragment.id
    setState({ type: 'loading', fragmentId: fragment.id })
    const clip = await clips.clipOf(fragment.audio.id)
    if (latest.current !== fragment.id) return
    if (clip.type !== 'decoded') {
      stop()
      return
    }
    playingSpan.current = loopSpanOf(clip.clip)
    player.play({
      buffer: clip.clip.buffer,
      loop: looped.has(fragment.id) ? playingSpan.current : undefined,
      fromSeconds,
      onEnded: stop,
    })
    setState({ type: 'playing', fragmentId: fragment.id })
  }

  useStarter({
    kind: 'clip',
    start: (scope) => {
      const fragment = scope.type === 'clip' ? library.find(({ id }) => id === scope.fragmentId) : undefined
      if (fragment !== undefined) void play(fragment)
    },
  })

  return {
    state,
    toggle: (fragment) => {
      if (state.type !== 'stopped' && state.fragmentId === fragment.id) stop()
      else void play(fragment)
    },
    looped,
    toggleLoop: (fragmentId) => {
      const loops = !looped.has(fragmentId)
      setLooped(new Set(loops ? [...looped, fragmentId] : [...looped].filter((id) => id !== fragmentId)))
      if (state.type === 'playing' && state.fragmentId === fragmentId) player.setLoop(loops ? playingSpan.current : undefined)
    },
    seek: (fragment, seconds) => {
      const jumps = state.type === 'playing' && state.fragmentId === fragment.id && player.seek(seconds).type === 'seeking'
      if (!jumps) void play(fragment, seconds)
    },
    positionSeconds: player.positionSeconds,
  }
}

const loopSpanOf = ({ audible }: DecodedClip): LoopSpan | undefined =>
  audible.seconds > 0 ? { startSeconds: audible.startSeconds, seconds: audible.seconds } : undefined
