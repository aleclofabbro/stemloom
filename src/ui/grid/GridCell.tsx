// One cell: empty, a loop (its waveform, once per pass of the section, and how
// it is fitted), or a nested section (a small map of its own grid). A fragment
// dragged from the library drops into any cell.

import { useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { AudioId } from '../../domain/fragment.ts'
import { cellAt, type Cell, type CellContent, type Grid } from '../../domain/grid.ts'
import type { Transposition } from '../../domain/key.ts'
import type { CellPlan, LoopFit, UnplayableReason } from '../../domain/renderPlan.ts'
import { formatBpm, formatClock, formatRate, formatSemitones } from '../format.ts'
import { draggedFragmentId, isDraggingFragment } from '../library/fragmentDrag.ts'
import { explainUnplayable } from '../messages.ts'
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
      <FitFlags fit={plan.fit} />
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
      <span class="nested__open">Open</span>
    </button>
    <div class="cell__fit numeric">
      <span class="meta" title="Tracks × sections inside">
        {grid.tracks.length} × {grid.sections.length}
      </span>
      {plan.type === 'loop' ? <FitFigures fit={plan.fit} /> : null}
      {plan.type === 'unplayable' ? <CellProblem reason={plan.reason} /> : null}
    </div>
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

/** Why the cell plays nothing. */
const CellProblem = ({ reason }: { readonly reason: UnplayableReason }) => {
  const { title, detail } = explainUnplayable(reason)
  return (
    <p class={`cell__problem cell__problem--${reason.type}`} title={detail}>
      {title}
    </p>
  )
}

const FitFlags = ({ fit }: { readonly fit: LoopFit }) => (
  <div class="cell__fit numeric">
    <FitFigures fit={fit} />
  </div>
)

// A loop at its own tempo plays at ×1.00: not worth a figure.
const rateTolerance = 0.005

// How the loop is fitted, in figures; in amber what was guessed or could not be done.
const FitFigures = ({ fit }: { readonly fit: LoopFit }) => (
  <>
    <span class="meta" title={`One pass of the loop in this section: ${formatClock(fit.periodSeconds)}`}>
      {fit.periodBars} {fit.periodBars === 1 ? 'bar' : 'bars'}
    </span>
    {Math.abs(fit.rate - 1) < rateTolerance ? null : (
      <span class="meta" title="Speed in this section: the section tempo over the loop tempo">
        {formatRate(fit.rate)}
      </span>
    )}
    <TranspositionFlag transposition={fit.transposition} />
    {fit.tempo.type === 'estimated_from_duration' ? (
      <span class="flag" title={`Tempo estimated from the length, as ${String(fit.tempo.bars)} bars. Set the BPM in the library to fix it.`}>
        ~{formatBpm(fit.tempo.bpm)} BPM
      </span>
    ) : null}
  </>
)

const TranspositionFlag = ({ transposition }: { readonly transposition: Transposition }) => {
  if (transposition.type === 'transpose')
    return transposition.semitones === 0 ? null : (
      <span class="meta" title="Transposed to the section key">
        {formatSemitones(transposition.semitones)}
      </span>
    )
  // In a section without a key nothing is transposed: no need to say it on every cell.
  if (transposition.reason === 'section_key_unknown') return null
  return (
    <span class="flag" title="Not transposed: its key is unknown. Set it in the library.">
      key?
    </span>
  )
}
