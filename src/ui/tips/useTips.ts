// The tips of this device: which one shows now, and what was seen, kept in
// localStorage. Components say when a moment has come; which tip shows, and
// for how long, is decided in the domain.

import { createContext } from 'preact'
import { useContext, useMemo, useState } from 'preact/hooks'
import { createSeenTips } from '../../adapters/storage/seenTips.ts'
import { dismissTip, forgetTips, offerTip, tipsFrom, type TipId, type Tips, type UndoKeys } from '../../domain/tips.ts'

export type TipsControls = {
  readonly showing: TipId | undefined
  readonly seen: readonly TipId[]
  /** Goes up each time the tips are asked for again: moments that still hold offer theirs anew. */
  readonly round: number
  /** The moment of this tip has come: it shows if it was never seen, when its turn comes. */
  readonly offer: (id: TipId) => void
  readonly dismiss: () => void
  /** "Show tips again". */
  readonly showAgain: () => void
}

export const useTipsState = (): TipsControls => {
  const storage = useMemo(() => createSeenTips(localStorage), [])
  const [tips, setTips] = useState<Tips>(() => tipsFrom(storage.read()))
  const [round, setRound] = useState(0)
  return useMemo(() => {
    const change = (next: (tips: Tips) => Tips) => {
      setTips((current) => {
        const changed = next(current)
        if (changed.seen !== current.seen) storage.write(changed.seen)
        return changed
      })
    }
    return {
      showing: tips.showing?.id,
      seen: tips.seen,
      round,
      offer: (id) => {
        change((current) => offerTip({ tips: current, id, now: Date.now() }))
      },
      dismiss: () => {
        change((current) => dismissTip({ tips: current, now: Date.now() }))
      },
      showAgain: () => {
        change(forgetTips)
        setRound((current) => current + 1)
      },
    }
  }, [tips, round, storage])
}

const noTips: TipsControls = {
  showing: undefined,
  seen: [],
  round: 0,
  offer: () => undefined,
  dismiss: () => undefined,
  showAgain: () => undefined,
}

export const TipsContext = createContext<TipsControls>(noTips)

export const useTips = (): TipsControls => useContext(TipsContext)

/** A space bar and Ctrl+Z are worth a tip only where there is a keyboard to press them on. */
export const hasKeyboard = (): boolean => matchMedia('(pointer: fine)').matches

export const undoKeysHere = (): UndoKeys => {
  if (!hasKeyboard()) return 'none'
  return /mac/i.test(navigator.userAgent) ? 'cmd' : 'ctrl'
}
