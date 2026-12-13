// Listening to the library, one fragment at a time.

import { useMemo, useRef, useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import { createPreviewPlayer } from '../../adapters/audio/previewPlayer.ts'
import type { Fragment, FragmentId } from '../../domain/fragment.ts'

export type PreviewState =
  | { readonly type: 'stopped' }
  | { readonly type: 'loading'; readonly fragmentId: FragmentId }
  | { readonly type: 'playing'; readonly fragmentId: FragmentId }

export type Preview = { readonly state: PreviewState; readonly toggle: (fragment: Fragment) => void }

export const usePreview = (clips: BrowserClips): Preview => {
  const player = useMemo(createPreviewPlayer, [])
  const [state, setState] = useState<PreviewState>({ type: 'stopped' })
  // The last fragment asked for: a slow decode must not start after another was chosen.
  const latest = useRef<FragmentId | undefined>(undefined)
  const play = async (fragment: Fragment) => {
    latest.current = fragment.id
    setState({ type: 'loading', fragmentId: fragment.id })
    const clip = await clips.clipOf(fragment.audio.id)
    if (latest.current !== fragment.id) return
    if (clip.type !== 'decoded') {
      setState({ type: 'stopped' })
      return
    }
    player.play({
      buffer: clip.clip.buffer,
      onEnded: () => {
        setState({ type: 'stopped' })
      },
    })
    setState({ type: 'playing', fragmentId: fragment.id })
  }
  return {
    state,
    toggle: (fragment) => {
      if (state.type !== 'stopped' && state.fragmentId === fragment.id) {
        latest.current = undefined
        player.stop()
        setState({ type: 'stopped' })
        return
      }
      void play(fragment)
    },
  }
}
