// A line moving across a section's column while it plays. It reads the audio
// clock at every frame and moves itself: the grid does not re-render.

import { useEffect, useRef } from 'preact/hooks'
import type { TimelineEntry } from '../../domain/renderPlan.ts'

type PlayheadProps = {
  /** When this section plays. */
  readonly entry: TimelineEntry
  /** The grid column of the section. */
  readonly column: number
  readonly positionSeconds: () => number | undefined
}

export const Playhead = ({ entry, column, positionSeconds }: PlayheadProps) => {
  const line = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0
    const draw = () => {
      const progress = ((positionSeconds() ?? 0) - entry.startSeconds) / entry.seconds
      if (line.current !== null) {
        line.current.hidden = progress < 0 || progress >= 1
        line.current.style.left = `${String(progress * 100)}%`
      }
      frame = requestAnimationFrame(draw)
    }
    draw()
    return () => {
      cancelAnimationFrame(frame)
    }
  }, [entry, positionSeconds])
  return (
    <div class="playhead" style={{ gridColumn: String(column) }} aria-hidden="true">
      <div ref={line} class="playhead__line" hidden />
    </div>
  )
}
