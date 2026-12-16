// A line moving across a section's column while it plays. It reads the audio
// clock at every frame and moves itself: the grid does not re-render. While
// nothing plays, a still line marks the cursor, where the next play starts.

import { useRef } from 'preact/hooks'
import type { TimelineEntry } from '../../domain/renderPlan.ts'
import { useAnimationFrame } from '../shell/useAnimationFrame.ts'
import { playheadLineAttribute } from './followPlayhead.ts'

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
  useAnimationFrame({
    active: true,
    draw: () => {
      const progress = ((positionSeconds() ?? 0) - entry.startSeconds) / entry.seconds
      if (line.current === null) return
      line.current.hidden = progress < 0 || progress >= 1
      line.current.style.left = `${String(progress * 100)}%`
    },
  })
  return (
    <div
      class="playhead"
      // An absolutely placed item needs both ends of its area: left open, they reach the edge of the grid.
      style={{ gridColumn: `${String(column)} / span 1`, gridRow: `${String(firstTrackRow)} / span ${String(rows)}` }}
      aria-hidden="true"
    >
      <div ref={line} class="playhead__line" hidden {...{ [playheadLineAttribute]: '' }} />
    </div>
  )
}

type ParkedPlayheadProps = {
  /** How far across the section's column the cursor waits. */
  readonly fraction: number
  readonly column: number
  readonly rows: number
}

/** The cursor while nothing plays: a still line where the next play starts. */
export const ParkedPlayhead = ({ fraction, column, rows }: ParkedPlayheadProps) => (
  <div
    class="playhead playhead--parked"
    style={{ gridColumn: `${String(column)} / span 1`, gridRow: `${String(firstTrackRow)} / span ${String(rows)}` }}
    aria-hidden="true"
  >
    <div class="playhead__line" style={{ left: `${String(fraction * 100)}%` }} />
  </div>
)
