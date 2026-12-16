// The whole grid at a glance, above it: a block per section, as wide as the
// section is long, every repeat counted, with a line per track where the
// track plays. It shows the
// form of the song when the grid itself is wider than the screen: the sections
// off screen are dimmed, a press brings one into view, and a line crosses it
// all while the song plays. Shift+click puts the cursor there as well; a
// still line marks the cursor while nothing plays.

import { useEffect, useRef, useState } from 'preact/hooks'
import { placeAcrossPasses, type CursorPlace } from '../../domain/cursor.ts'
import { cellAt, repeatOf, type Grid, type SectionId, type Track } from '../../domain/grid.ts'
import type { GridPlan, TimelineEntry } from '../../domain/renderPlan.ts'
import { formatClock } from '../format.ts'
import { fractionAcross, isSeekClick, keepSelectionOnSeek, seekHint } from '../shell/seekGesture.ts'
import { useAnimationFrame } from '../shell/useAnimationFrame.ts'
import { threadClass } from './thread.ts'

type SongOverviewProps = {
  /** The grid in view: the song, or a nested section. */
  readonly grid: Grid
  readonly plan: GridPlan
  /** The sections on screen in the grid below. */
  readonly inView: ReadonlySet<SectionId>
  /** What plays now, section by section; empty when nothing does. */
  readonly timeline: readonly TimelineEntry[]
  readonly positionSeconds: () => number | undefined
  /** The cursor, while nothing plays. */
  readonly parked: CursorPlace | undefined
  readonly onShow: (sectionId: SectionId) => void
  /** Moves the cursor there, and brings its section into view. */
  readonly onSeek: (place: CursorPlace) => void
}

// More tracks than this would be hairlines: the first ones draw the form well enough.
const mostTracksDrawn = 8

export const SongOverview = ({ grid, plan, inView, timeline, positionSeconds, parked, onShow, onSeek }: SongOverviewProps) => {
  const strip = useRef<HTMLDivElement>(null)
  const line = useRef<HTMLSpanElement>(null)
  // The section the line is in: it changes a few times a song, so it can be state.
  const [reached, setReached] = useState<SectionId | undefined>(undefined)
  useAnimationFrame({
    active: timeline.length > 0,
    draw: () => {
      if (strip.current === null || line.current === null) return
      const now = lineIn({ strip: strip.current, timeline, seconds: positionSeconds() ?? 0 })
      line.current.hidden = now === undefined
      if (now !== undefined) line.current.style.left = `${String(now.left)}px`
      setReached(now?.sectionId)
    },
  })
  // Nothing plays any more: the line does not stay where the play left it.
  const playing = timeline.length > 0
  useEffect(() => {
    if (!playing && line.current !== null) line.current.hidden = true
  }, [playing])
  const playingId = playing ? reached : undefined
  const tracks = grid.tracks.slice(0, mostTracksDrawn)
  const someAway = grid.sections.some(({ id }) => !inView.has(id))
  return (
    <nav class="overview" aria-label="Sections, each as wide as it is long">
      <div ref={strip} class="overview__strip">
        {grid.sections.map((section) => {
          const repeat = repeatOf(section)
          const seconds = (plan.find(({ sectionId }) => sectionId === section.id)?.seconds ?? 0) * repeat
          const times = repeat === 1 ? '' : ` ×${String(repeat)}`
          const playingHere = section.id === playingId
          return (
            <button
              key={section.id}
              type="button"
              class={`overview__section${someAway && !inView.has(section.id) ? ' is-away' : ''}${playingHere ? ' is-playing' : ''}`}
              style={{ flexGrow: String(Math.max(seconds, 0.001)) }}
              data-overview-section={section.id}
              aria-label={`Show ${section.name}: ${String(section.bars)} bars${times}, ${formatClock(seconds)}`}
              title={`${section.name} · ${String(section.bars)} bars${times} · ${formatClock(seconds)} · ${seekHint}`}
              onMouseDown={keepSelectionOnSeek}
              onClick={(event) => {
                if (isSeekClick(event))
                  onSeek(
                    placeAcrossPasses({
                      sectionId: section.id,
                      passes: repeat,
                      fraction: fractionAcross({ element: event.currentTarget, clientX: event.clientX }),
                    }),
                  )
                else onShow(section.id)
              }}
            >
              <span class="overview__tracks" aria-hidden="true">
                {tracks.map((track, trackIndex) => (
                  <OverviewTrack key={track.id} track={track} trackIndex={trackIndex} filled={cellAt({ section, trackId: track.id }).type !== 'empty'} />
                ))}
              </span>
              {parked?.sectionId === section.id ? (
                <span
                  class="overview__line overview__line--parked"
                  style={{ left: `${String(((Math.min(parked.pass, repeat - 1) + parked.fraction) / repeat) * 100)}%` }}
                  aria-hidden="true"
                />
              ) : null}
              <span class="overview__name" aria-hidden="true">
                <span class="overview__name-text">{section.name}</span>
                {repeat === 1 ? null : <span class="overview__repeat numeric">{times}</span>}
              </span>
            </button>
          )
        })}
        <span ref={line} class="overview__line" hidden aria-hidden="true" />
      </div>
    </nav>
  )
}

type OverviewTrackProps = { readonly track: Track; readonly trackIndex: number; readonly filled: boolean }

const OverviewTrack = ({ track, trackIndex, filled }: OverviewTrackProps) => (
  <span class={`overview__track ${threadClass({ track, trackIndex })}${filled ? ' is-filled' : ''}`} />
)

// --- one level down: where the line is ---------------------------------------------------------

type LineInInput = {
  readonly strip: HTMLElement
  readonly timeline: readonly TimelineEntry[]
  readonly seconds: number
}

type LineNow = { readonly sectionId: SectionId; readonly left: number }

// The section that plays at `seconds`, and how far across the strip the line is; undefined between plays.
const lineIn = ({ strip, timeline, seconds }: LineInInput): LineNow | undefined => {
  const entry = timeline.find(({ startSeconds, seconds: length }) => seconds >= startSeconds && seconds < startSeconds + length)
  if (entry === undefined) return undefined
  const block = [...strip.querySelectorAll<HTMLElement>('[data-overview-section]')].find(
    (each) => each.getAttribute('data-overview-section') === entry.sectionId,
  )
  if (block === undefined) return undefined
  // The block is all the passes of its section side by side: the line crosses it once, pass after pass.
  const progress = (entry.pass + (seconds - entry.startSeconds) / entry.seconds) / entry.passes
  return { sectionId: entry.sectionId, left: block.offsetLeft + progress * block.offsetWidth }
}
