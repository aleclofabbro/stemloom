// One transport for the whole app: a clip of the library, a section or the
// song, never two at once. Starting one stops whatever plays, without asking.
// The space bar starts or stops the last one used. Each player keeps its own
// audio and its own buttons; the transport only knows who holds the sound.

import { createContext } from 'preact'
import { useContext, useEffect, useRef } from 'preact/hooks'
import type { FragmentId } from '../../domain/fragment.ts'
import type { PlayScope } from '../../domain/renderPlan.ts'

/** What can play: a clip of the library, or the grid in view (a section of it, or all of it). */
export type TransportScope = { readonly type: 'clip'; readonly fragmentId: FragmentId } | PlayScope

/** Who plays now, and how to stop it. */
export type Holder = { readonly scope: TransportScope; readonly stop: () => void }

export type TransportState =
  | { readonly type: 'idle'; readonly last: TransportScope | undefined }
  | { readonly type: 'playing'; readonly holder: Holder }

/** The players that can start a scope again: the library for clips, the grid for the rest. */
export type StarterKind = 'clip' | 'grid'

export type Transport = {
  /** Something starts: whatever played is stopped first. Call the result when it stops. */
  readonly begin: (holder: Holder) => () => void
  /** Space bar: stops what plays, or plays again the last one used. */
  readonly toggle: () => void
  /** Something outside the app's players takes the sound (the video): whatever plays stops. */
  readonly stop: () => void
  readonly offerStart: (input: { readonly kind: StarterKind; readonly start: (scope: TransportScope) => void }) => () => void
}

export const createTransport = (): Transport => {
  let state: TransportState = { type: 'idle', last: undefined }
  const starters = new Map<StarterKind, (scope: TransportScope) => void>()
  return {
    begin: (holder) => {
      const before = state
      state = { type: 'playing', holder }
      if (before.type === 'playing' && before.holder !== holder) before.holder.stop()
      return () => {
        if (state.type === 'playing' && state.holder === holder) state = { type: 'idle', last: holder.scope }
      }
    },
    toggle: () => {
      if (state.type === 'playing') {
        state.holder.stop()
        return
      }
      if (state.last !== undefined) starters.get(starterKindOf(state.last))?.(state.last)
    },
    stop: () => {
      if (state.type === 'playing') state.holder.stop()
    },
    offerStart: ({ kind, start }) => {
      starters.set(kind, start)
      return () => {
        if (starters.get(kind) === start) starters.delete(kind)
      }
    },
  }
}

const starterKindOf = (scope: TransportScope): StarterKind => (scope.type === 'clip' ? 'clip' : 'grid')

export const TransportContext = createContext<Transport>(createTransport())

export const useTransport = (): Transport => useContext(TransportContext)

export type UseStarterInput = { readonly kind: StarterKind; readonly start: (scope: TransportScope) => void }

/** Lets the space bar start this player again, with its latest state. */
export const useStarter = ({ kind, start }: UseStarterInput): void => {
  const transport = useTransport()
  const latest = useRef(start)
  latest.current = start
  useEffect(
    () =>
      transport.offerStart({
        kind,
        start: (scope) => {
          latest.current(scope)
        },
      }),
    [transport, kind],
  )
}

/** The space bar, anywhere but in a field where it types: starts or stops the last scope used. */
export const useSpaceBarTransport = (transport: Transport): void => {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== ' ' || event.ctrlKey || event.metaKey || event.altKey || typesText(event.target) || keepsSpaceBar(event.target)) return
      // A focused button would also be pressed by the space bar: Solo would toggle again.
      event.preventDefault()
      if (event.type === 'keydown' && !event.repeat) transport.toggle()
    }
    window.addEventListener('keydown', onKey, { capture: true })
    window.addEventListener('keyup', onKey, { capture: true })
    return () => {
      window.removeEventListener('keydown', onKey, { capture: true })
      window.removeEventListener('keyup', onKey, { capture: true })
    }
  }, [transport])
}

// The video's dialog: the space bar presses its buttons, it does not start the song behind.
const keepsSpaceBar = (target: EventTarget | null): boolean =>
  target instanceof Element && target.closest('[data-space-bar="own"]') !== null

// Inputs where the space bar would only press them like a button: the transport takes it.
// Any other (text, number, a checkbox to tick) keeps its own use of the key.
const buttonLikeInputs = new Set(['button', 'image', 'range', 'reset', 'submit'])

/** True in a field where keys type: there they are not shortcuts. */
export const typesText = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  if (target.isContentEditable || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  return target instanceof HTMLInputElement && !buttonLikeInputs.has(target.type)
}
