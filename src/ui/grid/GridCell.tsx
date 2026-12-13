// One cell: empty, a loop (its name and waveform, and how it is fitted to the
// section), or a nested section. A fragment dragged from the library drops
// into any cell.

import { useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { Cell, CellContent, Grid } from '../../domain/grid.ts'
import type { Transposition } from '../../domain/key.ts'
import type { CellPlan, LoopFit, UnplayableReason } from '../../domain/renderPlan.ts'
import { formatBpm, formatClock, formatRate, formatSemitones } from '../format.ts'
import { draggedFragmentId, isDraggingFragment } from '../library/fragmentDrag.ts'
import { explainUnplayable } from '../messages.ts'
import { Waveform } from '../waveform/Waveform.tsx'

type GridCellProps = {
  /** "Drums in Verse": names the cell for assistive technology. */
  readonly label: string
  readonly cell: Cell
  /** How the cell plays in its section. */
  readonly plan: CellPlan
  readonly clips: BrowserClips
  readonly onSet: (content: CellContent) => void
  /** Zooms into the nested section. */
  readonly onOpen: () => void
}

export const GridCell = ({ label, cell, plan, clips, onSet, onOpen }: GridCellProps) => {
  const [droppingHere, setDroppingHere] = useState(false)
  const clear = () => {
    onSet({ type: 'empty' })
  }
  return (
    <div
      class={`cell cell--${cell.type}${droppingHere ? ' is-dropping' : ''}`}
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
      class="button button--icon cell__nest"
      title="Make this cell a nested section: its own tracks × sections, played here as one loop"
      onClick={onNest}
    >
      Nest
    </button>
  </>
)

type LoopCellProps = { readonly plan: CellPlan; readonly clips: BrowserClips; readonly onClear: () => void }

const LoopCell = ({ plan, clips, onClear }: LoopCellProps) => {
  if (plan.type !== 'loop' || plan.source.type !== 'fragment')
    return <CellTitle name="Loop" problem={plan.type === 'unplayable' ? plan.reason : undefined} onClear={onClear} />
  return (
    <>
      <CellTitle name={plan.source.name} problem={undefined} onClear={onClear} />
      <Waveform audioId={plan.source.audioId} clips={clips} />
      <FitFlags fit={plan.fit} />
    </>
  )
}

type NestedCellProps = {
  readonly grid: Grid
  readonly plan: CellPlan
  readonly onOpen: () => void
  readonly onClear: () => void
}

const NestedCell = ({ grid, plan, onOpen, onClear }: NestedCellProps) => (
  <>
    <CellTitle name="Nested section" problem={plan.type === 'unplayable' ? plan.reason : undefined} onClear={onClear} />
    <button type="button" class="nested" title="Open: zoom into this section" onClick={onOpen}>
      <span class="nested__size numeric">
        {grid.tracks.length} × {grid.sections.length}
      </span>
      <span class="nested__words">tracks × sections</span>
      <span class="nested__open">Open</span>
    </button>
    {plan.type === 'loop' ? <FitFlags fit={plan.fit} /> : null}
  </>
)

type CellTitleProps = {
  readonly name: string
  /** Why the cell plays nothing, when it does not. */
  readonly problem: UnplayableReason | undefined
  readonly onClear: () => void
}

const CellTitle = ({ name, problem, onClear }: CellTitleProps) => (
  <>
    <div class="cell__title">
      <span class="cell__name" title={name}>
        {name}
      </span>
      <button type="button" class="button button--icon" aria-label={`Clear ${name}`} title="Clear the cell" onClick={onClear}>
        ×
      </button>
    </div>
    {problem === undefined ? null : <CellProblem reason={problem} />}
  </>
)

const CellProblem = ({ reason }: { readonly reason: UnplayableReason }) => {
  const { title, detail } = explainUnplayable(reason)
  return (
    <p class={`cell__problem cell__problem--${reason.type}`} title={detail}>
      {title}
    </p>
  )
}

// How the loop is fitted, in figures; in amber what was guessed or could not be done.
const FitFlags = ({ fit }: { readonly fit: LoopFit }) => (
  <div class="cell__fit numeric">
    <span class="meta" title="Speed in this section: the section tempo over the loop tempo">
      {formatRate(fit.rate)}
    </span>
    <span class="meta" title="One pass of the loop in this section">
      {fit.periodBars} {fit.periodBars === 1 ? 'bar' : 'bars'} · {formatClock(fit.periodSeconds)}
    </span>
    {fit.tempo.type === 'estimated_from_duration' ? (
      <span class="flag" title={`Tempo estimated from the length, as ${String(fit.tempo.bars)} bars. Set the BPM in the library to fix it.`}>
        ~{formatBpm(fit.tempo.bpm)} BPM
      </span>
    ) : null}
    <TranspositionFlag transposition={fit.transposition} />
  </div>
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
