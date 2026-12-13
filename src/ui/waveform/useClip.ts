import { useEffect, useState } from 'preact/hooks'
import type { BrowserClips, ClipOutcome } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'

export type ClipState = { readonly type: 'loading' } | ClipOutcome

export type UseClipInput = { readonly audioId: AudioId; readonly clips: BrowserClips }

/** The decoded clip of an audio id, decoded once and shared by every view of it. */
export const useClip = ({ audioId, clips }: UseClipInput): ClipState => {
  const [state, setState] = useState<ClipState>({ type: 'loading' })
  useEffect(() => {
    let current = true
    setState({ type: 'loading' })
    void clips.clipOf(audioId).then((outcome) => {
      if (current) setState(outcome)
    })
    return () => {
      current = false
    }
  }, [audioId, clips])
  return state
}
