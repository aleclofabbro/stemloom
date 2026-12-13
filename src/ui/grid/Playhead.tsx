// A line moving across a section's column while it plays. It reads the audio
// clock at every frame and moves itself: the grid does not re-render.

import { useEffect, useRef } from 'preact/hooks'
import type { TimelineEntry } from '../../domain/renderPlan.ts'

type PlayheadProps = {
  /** When this section plays. */
  readonly entry: TimelineEntry
  /** The grid column of the section. */
  readonly column: number
  /** How many track rows it crosses, below the section headers. */
  readonly rows: number
  readonly positionSeconds: () => number | undefined
}

// The first row holds the section headers; tracks follow.
const firstTrackRow = 2

export const Playhead = ({ entry, column, rows, positionSeconds }: PlayheadProps) => {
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
    <div
      class="playhead"
      // An absolutely placed item needs both ends of its area: left open, they reach the edge of the grid.
      style={{ gridColumn: `${String(column)} / span 1`, gridRow: `${String(firstTrackRow)} / span ${String(rows)}` }}
      aria-hidden="true"
    >
      <div ref={line} class="playhead__line" hidden />
    </div>
  )
}
