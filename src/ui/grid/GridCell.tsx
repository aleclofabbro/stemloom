// One cell: empty, a loop (its waveform, once per pass of the section, and how
// it is fitted), or a nested section (a small map of its own grid). A fragment
// dragged from the library drops into any cell, and so does another cell,
// dragged with Alt held, moved or copied; the same is done without dragging,
// by picking one and pressing the other. Its menu opens a small panel that
// tweaks how this cell plays what it holds. The figures at its foot open into
// words when pressed. Across the cell runs the section's time: shift+click
// moves the cursor there, on any cell, the nested section's map included.

import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import type { AudioId, FragmentId } from '../../domain/fragment.ts'
import { cellAt, type Cell, type Grid, type GridStep } from '../../domain/grid.ts'
import { gainDbOf, keepsFormants, shiftOf, strainsOf, type CellPlan, type LoopFit, type UnplayableReason } from '../../domain/renderPlan.ts'
import type { PlayableTiming } from '../../domain/timing.ts'
import { noLoopTweak, type LoopTweak } from '../../domain/tweak.ts'
import { formatBpm, formatGain, formatRate, formatSemitones } from '../format.ts'
import { draggedFragmentId, isDraggingFragment } from '../library/fragmentDrag.ts'
import { draggedCell, isDraggingCell, startCellDrag } from './cellDrag.ts'
import {
  explainFit,
  explainTimeFeel,
  explainTimingInCell,
  explainUnplayable,
  isRestretched,
  timeFeelMark,
  timingMark,
} from '../messages.ts'
import { Menu } from '../shell/Menu.tsx'
import { fractionAcross, isSeekClick, keepSelectionOnSeek, seekHint } from '../shell/seekGesture.ts'
import { LoopTweakPanel } from '../tweak/TweakPanels.tsx'
import { Waveform } from '../waveform/Waveform.tsx'
import { threadClass } from './thread.ts'

/** What a cell is to what is being placed: nothing, where it comes from, or a place it can go. */
export type CellTarget =
  | { readonly type: 'none' }
  | { readonly type: 'source' }
  /** `label` says the whole act: "Put Lazy drums in Bass in Verse". */
  | { readonly type: 'place'; readonly label: string }

/** What a cell is asked to do, by its buttons, its menu or a drop. */
export type CellAction =
  | { readonly type: 'clear' }
  | { readonly type: 'nest' }
  /** A loop of the library goes in: dropped here. */
  | { readonly type: 'loop'; readonly fragmentId: FragmentId }
  /** The cell asks the library for a loop. */
  | { readonly type: 'ask_loop' }
  /** Its content is picked up, to move or to copy to the cell pressed next. */
  | { readonly type: 'pick'; readonly stays: boolean }
  /** What is being placed is put here. */
  | { readonly type: 'place' }
  /** Another cell of the grid was dropped here. */
  | { readonly type: 'take'; readonly from: GridStep; readonly stays: boolean }
  /** How it plays what it holds, changed: only what changes. */
  | { readonly type: 'tweak'; readonly tweak: Partial<LoopTweak> }

type GridCellProps = {
  /** "Drums in Verse": names the cell for assistive technology. */
  readonly label: string
  /** Where it is in the grid: what a drag of it carries. */
  readonly at: GridStep
  /** The class of its track's thread colour. */
  readonly thread: string
  /** Its track is not heard: muted, or left out by a solo. */
  readonly silenced: boolean
  readonly cell: Cell
  /** How the cell plays in its section. */
  readonly plan: CellPlan
  readonly clips: BrowserClips
  readonly target: CellTarget
  readonly onAction: (action: CellAction) => void
  /** Zooms into the nested section. */
  readonly onOpen: () => void
  /** Moves the cursor this far across the section. */
  readonly onSeek: (fraction: number) => void
}

export const GridCell = ({ label, at, thread, silenced, cell, plan, clips, target, onAction, onOpen, onSeek }: GridCellProps) => {
  const [droppingHere, setDroppingHere] = useState(false)
  const clear = () => {
    onAction({ type: 'clear' })
  }
  const pick = (stays: boolean) => {
    onAction({ type: 'pick', stays })
  }
  const [tweaking, setTweaking] = useState(false)
  const filled: FilledCellProps = {
    onClear: clear,
    onPick: pick,
    onTweak: () => {
      setTweaking(!tweaking)
    },
  }
  const states = `${silenced ? ' is-silenced' : ''}${plan.type === 'unplayable' ? ' is-unplayable' : ''}${droppingHere ? ' is-dropping' : ''}${target.type === 'none' ? '' : ` is-${target.type}`}`
  return (
    <div
      class={`cell cell--${cell.type} ${thread}${states}`}
      role="group"
      aria-label={label}
      title={cell.type === 'empty' ? seekHint : `${seekHint} · Alt+drag: move to another cell (Ctrl too: copy)`}
      draggable={cell.type !== 'empty'}
      onDragStart={(event) => {
        // Only with Alt: a plain press and move is not taken for a drag.
        if (!event.altKey) {
          event.preventDefault()
          return
        }
        if (event.dataTransfer !== null) startCellDrag({ data: event.dataTransfer, from: at })
      }}
      onMouseDown={keepSelectionOnSeek}
      onClick={(event) => {
        if (!isSeekClick(event) || !seeksFrom(event.target)) return
        event.preventDefault()
        onSeek(fractionAcross({ element: event.currentTarget, clientX: event.clientX }))
      }}
      onDragOver={(event) => {
        if (!isDraggingFragment(event.dataTransfer) && !isDraggingCell(event.dataTransfer)) return
        event.preventDefault()
        setDroppingHere(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDroppingHere(false)
      }}
      onDrop={(event) => {
        setDroppingHere(false)
        // Alt started the drag: Ctrl as well makes it a copy.
        const dropped = event.dataTransfer === null ? undefined : droppedOf({ data: event.dataTransfer, copies: event.ctrlKey })
        if (dropped === undefined) return
        event.preventDefault()
        onAction(dropped)
      }}
    >
      {cell.type === 'empty' ? (
        <EmptyCell
          onAskLoop={() => {
            onAction({ type: 'ask_loop' })
          }}
          onNest={() => {
            onAction({ type: 'nest' })
          }}
        />
      ) : null}
      {cell.type === 'loop' ? <LoopCell plan={plan} tweak={cell.tweak} clips={clips} {...filled} /> : null}
      {cell.type === 'section' ? <NestedCell grid={cell.grid} tweak={cell.tweak} plan={plan} onOpen={onOpen} {...filled} /> : null}
      {tweaking && cell.type !== 'empty' ? (
        <LoopTweakPanel
          name={cell.type === 'loop' && plan.type === 'loop' && plan.source.type === 'fragment' ? plan.source.name : 'Nested section'}
          tweak={cell.tweak ?? noLoopTweak}
          onChange={(tweak) => {
            onAction({ type: 'tweak', tweak })
          }}
          onClose={() => {
            setTweaking(false)
          }}
        />
      ) : null}
      {target.type === 'place' ? (
        <button
          type="button"
          class="cell__target"
          aria-label={target.label}
          {...{ [cellTargetAttribute]: '' }}
          onClick={() => {
            onAction({ type: 'place' })
          }}
        >
          {cell.type === 'empty' ? 'Put here' : 'Replace'}
        </button>
      ) : null}
    </div>
  )
}

/** Marks the button of a cell that takes what is being placed: the arrow keys move among them. */
export const cellTargetAttribute = 'data-cell-target'

// Shift+click seeks from the cell's surface, its waveform and the nested map; its buttons, menu and panel keep the press.
const seeksFrom = (target: EventTarget | null): boolean =>
  target instanceof Element &&
  (target.closest('.nested') !== null || target.closest('button, input, select, label, .menu, .cell__explained, .cell__tweak') === null)

type DroppedOfInput = { readonly data: DataTransfer; readonly copies: boolean }

// A fragment of the library, or a cell of this grid: moved, or copied with Ctrl held.
const droppedOf = ({ data, copies }: DroppedOfInput): CellAction | undefined => {
  const fragmentId = draggedFragmentId(data)
  if (fragmentId !== undefined) return { type: 'loop', fragmentId }
  const from = draggedCell(data)
  return from === undefined ? undefined : { type: 'take', from, stays: copies }
}

type EmptyCellProps = { readonly onAskLoop: () => void; readonly onNest: () => void }

const EmptyCell = ({ onAskLoop, onNest }: EmptyCellProps) => (
  <>
    <button
      type="button"
      class="button button--small cell__add"
      title="Choose a loop in the library for this cell; or drag one here"
      onClick={onAskLoop}
    >
      + Loop
    </button>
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

type FilledCellProps = {
  readonly onClear: () => void
  /** Picks the content up, to move it, or to copy it when it stays. */
  readonly onPick: (stays: boolean) => void
  /** Opens or closes its tweak panel. */
  readonly onTweak: () => void
}

type LoopCellProps = FilledCellProps & {
  readonly plan: CellPlan
  readonly tweak: LoopTweak | undefined
  readonly clips: BrowserClips
}

const LoopCell = ({ plan, tweak, clips, onClear, onPick, onTweak }: LoopCellProps) => {
  if (plan.type !== 'loop' || plan.source.type !== 'fragment')
    return (
      <>
        <CellTitle name="Loop" onClear={onClear} onPick={onPick} onTweak={onTweak} />
        <div class="cell__silence" aria-hidden="true" />
        {plan.type === 'unplayable' ? <CellProblem reason={plan.reason} /> : null}
      </>
    )
  return (
    <>
      <CellTitle name={plan.source.name} onClear={onClear} onPick={onPick} onTweak={onTweak} />
      <Passes fit={plan.fit} audioId={plan.source.audioId} clips={clips} />
      <FitLine fit={plan.fit} tweak={tweak} timing={plan.timing} />
    </>
  )
}

// Past this many passes the waveforms would be slivers: one pass is drawn across the cell instead.
const mostPassesDrawn = 16

type PassesProps = { readonly fit: LoopFit; readonly audioId: AudioId; readonly clips: BrowserClips }

/**
 * The loop as the section plays it: once per pass, the last pass cut where the
 * section ends, each drawn with the stretch of the loop it plays, from its
 * first sound: a tail cut off at its bars is not drawn.
 */
const Passes = ({ fit, audioId, clips }: PassesProps) => {
  const passes = fit.repetitions.length <= mostPassesDrawn ? fit.repetitions : fit.repetitions.slice(0, 1)
  // A loop shorter than its bars leaves the end of each pass silent.
  const sounding = Math.min(1, fit.sourceSeconds / (fit.rate * fit.periodSeconds))
  return (
    <div class="passes">
      {passes.map((pass, index) => (
        <div key={index} class="passes__pass" style={{ flexGrow: String(pass.seconds / fit.periodSeconds) }}>
          <div class="passes__clip" style={{ width: percent((sounding * fit.periodSeconds) / pass.seconds) }}>
            <Waveform audioId={audioId} clips={clips} playedSeconds={fit.sourceSeconds} />
          </div>
        </div>
      ))}
    </div>
  )
}

const percent = (ratio: number): string => `${String(Math.round(ratio * 10000) / 100)}%`

type NestedCellProps = FilledCellProps & {
  readonly grid: Grid
  readonly tweak: LoopTweak | undefined
  readonly plan: CellPlan
  readonly onOpen: () => void
}

const NestedCell = ({ grid, tweak, plan, onOpen, onClear, onPick, onTweak }: NestedCellProps) => (
  <>
    <CellTitle name="Nested section" onClear={onClear} onPick={onPick} onTweak={onTweak} />
    <button
      type="button"
      class="nested"
      title={`Open: zoom into this section · ${seekHint}`}
      onClick={(event) => {
        // Shift+click is the cell's: it moves the cursor, it does not open.
        if (!isSeekClick(event)) onOpen()
      }}
    >
      <MiniGrid grid={grid} />
      <span class="nested__open">
        Open <span aria-hidden="true">›</span>
      </span>
    </button>
    {plan.type === 'loop' ? <FitLine fit={plan.fit} tweak={tweak} size={grid} /> : null}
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

type CellTitleProps = FilledCellProps & { readonly name: string }

// The name, the one press that empties the cell, and a menu to take what it holds elsewhere or tweak how it plays.
const CellTitle = ({ name, onClear, onPick, onTweak }: CellTitleProps) => (
  <div class="cell__title">
    <span class="cell__name" title={name}>
      {name}
    </span>
    <Menu
      label={`Move, copy or tweak ${name}`}
      items={[
        {
          label: 'Tweak…',
          title: 'Semitones, its own key, half or double time, gain: in this cell only',
          onSelect: onTweak,
        },
        {
          label: 'Move to…',
          title: 'Then press the cell it goes to',
          onSelect: () => {
            onPick(false)
          },
        },
        {
          label: 'Copy to…',
          title: 'Then press the cell the copy goes to',
          onSelect: () => {
            onPick(true)
          },
        },
      ]}
    />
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
  /** How the cell plays it: what it changes is in the line too. */
  readonly tweak?: LoopTweak | undefined
  /** How a loop's length agrees with its bars: marked when it is off them. */
  readonly timing?: PlayableTiming
  /** For a nested section: the grid inside, whose size leads the line. */
  readonly size?: Grid
}

// How the loop is fitted, in figures; in amber what was guessed, could not be done, or pushes the loop too far. Pressed, the figures are put into words.
const FitLine = ({ fit, tweak = noLoopTweak, timing, size }: FitLineProps) => {
  const strains = strainsOf(fit)
  const time = timeFeelMark(tweak.time)
  const gainDb = gainDbOf(fit)
  const detail = [
    size === undefined ? undefined : explainSize(size),
    explainTimeFeel(tweak.time),
    explainFit(fit),
    timing === undefined ? undefined : explainTimingInCell(timing),
  ]
  return (
    <CellNote detail={detail.filter((sentence) => sentence !== undefined).join(' ')}>
      {size === undefined ? null : (
        <span class="meta">
          {size.tracks.length} × {size.sections.length}
        </span>
      )}
      <span class="meta">
        {fit.periodBars} {fit.periodBars === 1 ? 'bar' : 'bars'}
      </span>
      {time === undefined ? null : <span class="meta is-tweaked">{time}</span>}
      {isRestretched(fit) ? <span class={strains.includes('stretched_far') ? 'flag' : 'meta'}>{formatRate(fit.rate)}</span> : null}
      {timing === undefined ? null : <TimingFlag timing={timing} />}
      <TranspositionFlag fit={fit} far={strains.includes('shifted_far')} />
      {gainDb === 0 ? null : <span class="meta is-tweaked">{formatGain(gainDb)}</span>}
      {fit.tempo.type === 'declared' ? null : <span class="flag">~{formatBpm(fit.tempo.bpm)} BPM</span>}
    </CellNote>
  )
}

const explainSize = (grid: Grid): string =>
  `${String(grid.tracks.length)} × ${String(grid.sections.length)}: tracks × sections inside.`

// Stretched to its bars, quietly; kept off them or too far off, in amber.
const TimingFlag = ({ timing }: { readonly timing: PlayableTiming }) => {
  const mark = timingMark(timing)
  if (mark === undefined) return null
  return <span class={mark.tone === 'flag' ? 'flag' : 'meta'}>{mark.text}</span>
}

type TranspositionFlagProps = {
  readonly fit: LoopFit
  /** Moved further than it sounds like itself. */
  readonly far: boolean
}

// The whole shift, the cell's semitones included; its own key kept by the cell, and a key unknown, said too.
const TranspositionFlag = ({ fit, far }: TranspositionFlagProps) => {
  const { transposition, performance } = fit
  const shift = shiftOf(fit)
  const byCell = performance?.semitones !== undefined && performance.semitones !== 0
  const formants = keepsFormants(fit) && shift !== 0 ? ' ·f' : ''
  const shifted =
    shift === 0 ? null : (
      <span class={far ? 'flag' : byCell ? 'meta is-tweaked' : 'meta'} title={formants === '' ? undefined : 'Formants kept'}>
        {formatSemitones(shift)}
        {formants}
      </span>
    )
  // Drums have no notes to move, and in a section without a key nothing is transposed: no need to say it on every cell.
  if (transposition.type === 'keep_original' && transposition.reason === 'loop_key_unknown')
    return (
      <>
        <span class="flag">key?</span>
        {shifted}
      </>
    )
  if (transposition.type === 'keep_original' && transposition.reason === 'kept_by_cell')
    return (
      <>
        <span class="meta is-tweaked">own key</span>
        {shifted}
      </>
    )
  return shifted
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
