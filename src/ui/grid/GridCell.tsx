// One cell: empty, a loop (its waveform, once per pass of the section, and how
// it is fitted), or a nested section (a small map of its own grid). A fragment
// dragged from the library drops into any cell. The figures at its foot open
// into words when pressed.

import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'
import { cellAt, type Cell, type CellContent, type Grid } from '../../domain/grid.ts'
import type { Transposition } from '../../domain/key.ts'
import type { CellPlan, LoopFit, UnplayableReason } from '../../domain/renderPlan.ts'
import { formatBpm, formatRate, formatSemitones } from '../format.ts'
import { draggedFragmentId, isDraggingFragment } from '../library/fragmentDrag.ts'
import { explainFit, explainUnplayable, isRestretched } from '../messages.ts'
import { Waveform } from '../waveform/Waveform.tsx'
import { threadClass } from './thread.ts'

type GridCellProps = {
  /** "Drums in Verse": names the cell for assistive technology. */
  readonly label: string
  /** The class of its track's thread colour. */
  readonly thread: string
  /** Its track is not heard: muted, or left out by a solo. */
  readonly silenced: boolean
  readonly cell: Cell
  /** How the cell plays in its section. */
  readonly plan: CellPlan
  readonly clips: BrowserClips
  readonly onSet: (content: CellContent) => void
  /** Zooms into the nested section. */
  readonly onOpen: () => void
}

export const GridCell = ({ label, thread, silenced, cell, plan, clips, onSet, onOpen }: GridCellProps) => {
  const [droppingHere, setDroppingHere] = useState(false)
  const clear = () => {
    onSet({ type: 'empty' })
  }
  const states = `${silenced ? ' is-silenced' : ''}${plan.type === 'unplayable' ? ' is-unplayable' : ''}${droppingHere ? ' is-dropping' : ''}`
  return (
    <div
      class={`cell cell--${cell.type} ${thread}${states}`}
      role="group"
      aria-label={label}
      onDragOver={(event) => {
        if (!isDraggingFragment(event.dataTransfer)) return
        event.preventDefault()
        setDroppingHere(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDroppingHere(false)
      }}
      onDrop={(event) => {
        setDroppingHere(false)
        const fragmentId = event.dataTransfer === null ? undefined : draggedFragmentId(event.dataTransfer)
        if (fragmentId === undefined) return
        event.preventDefault()
        onSet({ type: 'loop', fragmentId })
      }}
    >
      {cell.type === 'empty' ? (
        <EmptyCell
          onNest={() => {
            onSet({ type: 'section' })
          }}
        />
      ) : null}
      {cell.type === 'loop' ? <LoopCell plan={plan} clips={clips} onClear={clear} /> : null}
      {cell.type === 'section' ? <NestedCell grid={cell.grid} plan={plan} onOpen={onOpen} onClear={clear} /> : null}
    </div>
  )
}

const EmptyCell = ({ onNest }: { readonly onNest: () => void }) => (
  <>
    <span class="cell__hint">Drop a loop</span>
    <button
      type="button"
      class="button button--small cell__nest"
      title="Make this cell a nested section: its own tracks × sections, played here as one loop"
      onClick={onNest}
    >
      Nest a section
    </button>
  </>
)

type LoopCellProps = { readonly plan: CellPlan; readonly clips: BrowserClips; readonly onClear: () => void }

const LoopCell = ({ plan, clips, onClear }: LoopCellProps) => {
  if (plan.type !== 'loop' || plan.source.type !== 'fragment')
    return (
      <>
        <CellTitle name="Loop" onClear={onClear} />
        <div class="cell__silence" aria-hidden="true" />
        {plan.type === 'unplayable' ? <CellProblem reason={plan.reason} /> : null}
      </>
    )
  return (
    <>
      <CellTitle name={plan.source.name} onClear={onClear} />
      <Passes fit={plan.fit} audioId={plan.source.audioId} clips={clips} />
      <FitLine fit={plan.fit} />
    </>
  )
}

// Past this many passes the waveforms would be slivers: one pass is drawn across the cell instead.
const mostPassesDrawn = 16

type PassesProps = { readonly fit: LoopFit; readonly audioId: AudioId; readonly clips: BrowserClips }

/** The loop as the section plays it: its waveform once per pass, the last pass cut where the section ends. */
const Passes = ({ fit, audioId, clips }: PassesProps) => {
  const passes = fit.repetitions.length <= mostPassesDrawn ? fit.repetitions : fit.repetitions.slice(0, 1)
  // A loop shorter than its bars leaves the end of each pass silent.
  const sounding = Math.min(1, fit.sourceSeconds / (fit.rate * fit.periodSeconds))
  return (
    <div class="passes">
      {passes.map((pass, index) => (
        <div key={index} class="passes__pass" style={{ flexGrow: String(pass.seconds / fit.periodSeconds) }}>
          <div class="passes__clip" style={{ width: percent((sounding * fit.periodSeconds) / pass.seconds) }}>
            <Waveform audioId={audioId} clips={clips} />
          </div>
        </div>
      ))}
    </div>
  )
}

const percent = (ratio: number): string => `${String(Math.round(ratio * 10000) / 100)}%`

type NestedCellProps = {
  readonly grid: Grid
  readonly plan: CellPlan
  readonly onOpen: () => void
  readonly onClear: () => void
}

const NestedCell = ({ grid, plan, onOpen, onClear }: NestedCellProps) => (
  <>
    <CellTitle name="Nested section" onClear={onClear} />
    <button type="button" class="nested" title="Open: zoom into this section" onClick={onOpen}>
      <MiniGrid grid={grid} />
      <span class="nested__open">
        Open <span aria-hidden="true">›</span>
      </span>
    </button>
    {plan.type === 'loop' ? <FitLine fit={plan.fit} size={grid} /> : null}
    {plan.type === 'unplayable' ? <CellProblem reason={plan.reason} /> : null}
  </>
)

// A nested grid larger than this is drawn by its first tracks and sections.
const miniGridLimits = { tracks: 5, sections: 16 } as const

/** The nested grid in small: a row per track, a block per section as wide as its bars, lit where a cell is filled. */
const MiniGrid = ({ grid }: { readonly grid: Grid }) => {
  const tracks = grid.tracks.slice(0, miniGridLimits.tracks)
  const sections = grid.sections.slice(0, miniGridLimits.sections)
  return (
    <span
      class="minigrid"
      aria-hidden="true"
      style={{ gridTemplateColumns: sections.map(({ bars }) => `${String(bars)}fr`).join(' ') }}
    >
      {tracks.map((track, trackIndex) =>
        sections.map((section) => (
          <span
            key={`${track.id} ${section.id}`}
            class={`minigrid__cell ${threadClass({ track, trackIndex })}${cellAt({ section, trackId: track.id }).type === 'empty' ? '' : ' is-filled'}`}
          />
        )),
      )}
    </span>
  )
}

type CellTitleProps = { readonly name: string; readonly onClear: () => void }

const CellTitle = ({ name, onClear }: CellTitleProps) => (
  <div class="cell__title">
    <span class="cell__name" title={name}>
      {name}
    </span>
    <button type="button" class="button button--icon cell__clear" aria-label={`Clear ${name}`} title="Clear the cell" onClick={onClear}>
      ×
    </button>
  </div>
)

/** Why the cell plays nothing: named in the cell, with what to do about it a press away. */
const CellProblem = ({ reason }: { readonly reason: UnplayableReason }) => {
  const { title, detail } = explainUnplayable(reason)
  return (
    <CellNote detail={detail ?? title}>
      <span class={`cell__problem cell__problem--${reason.type}`}>{title}</span>
    </CellNote>
  )
}

type FitLineProps = {
  readonly fit: LoopFit
  /** For a nested section: the grid inside, whose size leads the line. */
  readonly size?: Grid
}

// How the loop is fitted, in figures; in amber what was guessed or could not be done. Pressed, the figures are put into words.
const FitLine = ({ fit, size }: FitLineProps) => (
  <CellNote detail={`${size === undefined ? '' : `${explainSize(size)} `}${explainFit(fit)}`}>
    {size === undefined ? null : (
      <span class="meta">
        {size.tracks.length} × {size.sections.length}
      </span>
    )}
    <span class="meta">
      {fit.periodBars} {fit.periodBars === 1 ? 'bar' : 'bars'}
    </span>
    {isRestretched(fit) ? <span class="meta">{formatRate(fit.rate)}</span> : null}
    <TranspositionFlag transposition={fit.transposition} />
    {fit.tempo.type === 'estimated_from_duration' ? <span class="flag">~{formatBpm(fit.tempo.bpm)} BPM</span> : null}
  </CellNote>
)

const explainSize = (grid: Grid): string =>
  `${String(grid.tracks.length)} × ${String(grid.sections.length)}: tracks × sections inside.`

const TranspositionFlag = ({ transposition }: { readonly transposition: Transposition }) => {
  if (transposition.type === 'transpose')
    return transposition.semitones === 0 ? null : <span class="meta">{formatSemitones(transposition.semitones)}</span>
  // In a section without a key nothing is transposed: no need to say it on every cell.
  if (transposition.reason === 'section_key_unknown') return null
  return <span class="flag">key?</span>
}

type CellNoteProps = {
  /** What the short line means, in a sentence or two. */
  readonly detail: string
  readonly children: ComponentChildren
}

/**
 * The line at the foot of a cell: short, and a button. Pressed, it opens what
 * it means in words, in the cell: no tooltip needed, so it works by touch and
 * from the keyboard as well.
 */
const CellNote = ({ detail, children }: CellNoteProps) => {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        class="cell__fit numeric"
        aria-expanded={open}
        title={open ? 'Hide what these mean' : 'What do these mean?'}
        onClick={() => {
          setOpen(!open)
        }}
      >
        {children}
      </button>
      {open ? <p class="cell__explained">{detail}</p> : null}
    </>
  )
}
