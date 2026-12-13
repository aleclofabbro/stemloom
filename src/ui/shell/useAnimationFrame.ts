// A callback at every frame while something moves: a playhead, a clock. It
// writes to the page itself, so nothing re-renders sixty times a second.

import { useEffect, useRef } from 'preact/hooks'

export type UseAnimationFrameInput = {
  /** False while nothing moves: no frame is asked for. */
  readonly active: boolean
  readonly draw: () => void
}

export const useAnimationFrame = ({ active, draw }: UseAnimationFrameInput): void => {
  const latest = useRef(draw)
  latest.current = draw
  useEffect(() => {
    if (!active) return undefined
    let frame = 0
    const step = () => {
      latest.current()
      frame = requestAnimationFrame(step)
    }
    step()
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [active])
}
