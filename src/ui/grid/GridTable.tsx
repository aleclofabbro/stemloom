// The grid itself: a header per section along the top, a header per track down
// the side, a cell where they cross. Every change goes out as grid edits, one
// gesture at a time. While something is being placed, every cell it can go
// to offers a button, and the arrow keys walk among them.

import { Fragment } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import {
  cellAt,
  copyNameOf,
  newSectionParams,
  newTrackName,
  type Cell,
  type Grid,
  type GridStep,
  type Section,
  type SectionId,
  type SectionParams,
  type TempoAndKey,
  type Track,
  type TrackId,
} from '../../domain/grid.ts'
import { placeInColumn } from '../../domain/cursor.ts'
import type { TrackMix } from '../../domain/mix.ts'
import { playsAnything, type CellPlan, type GridPlan, type SectionPlan, type TimelineEntry } from '../../domain/renderPlan.ts'
import { stickyColumnAttribute, useFollowPlayhead } from './followPlayhead.ts'
import type { Placing } from '../placing.ts'
import { cellTargetAttribute, GridCell, type CellAction, type CellTarget } from './GridCell.tsx'
import { cellLabelOf, editsToNest, type GridEditHere } from './gridEdits.ts'
import { ParkedPlayhead, Playhead } from './Playhead.tsx'
import { SectionHeader, type SectionActivity } from './SectionHeader.tsx'
import { useSectionsInView } from './sectionsInView.ts'
import { SongOverview } from './SongOverview.tsx'
import { freeThread, threadClass } from './thread.ts'
import { TrackHeader } from './TrackHeader.tsx'
import type { GridPlayer, PlayerState } from './useGridPlayer.ts'
import { wavFileName } from './wavFileName.ts'

type GridTableProps = {
  /** The grid in view: the song, or a nested section. */
  readonly grid: Grid
  readonly plan: GridPlan
  /** For a nested grid, the section it sits in. */
  readonly enclosing: Pick<SectionParams, 'bars'> | undefined
  /** The tempo and key of the grid in view: what its sections follow unless they have their own. */
  readonly gridTempoAndKey: TempoAndKey
  readonly clips: BrowserClips
  /** Fresh ids for new tracks and sections. */
  readonly ids: () => string
  /** The tracks of the grid, with a volume being dragged in place of the recorded one. */
  readonly tracks: readonly Track[]
  readonly mix: TrackMix
  /** The tracks heard, after mute and solo. */
  readonly audibleTrackIds: readonly TrackId[]
  readonly player: GridPlayer
  /** The sections whose own play goes round until stopped. */
  readonly loopedSections: ReadonlySet<SectionId>
  readonly onToggleLoop: (sectionId: SectionId) => void
  readonly onMute: (trackId: TrackId) => void
  readonly onSolo: (trackId: TrackId) => void
  /** A volume while it is dragged: heard, not recorded yet. */
  readonly onVolumeDraft: (trackId: TrackId, volume: number) => void
  /** What is on its way to a cell, if anything. */
  readonly placing: Placing
  /** A cell of this grid is picked up, or asks the library for a loop; or what was picked is put back. */
  readonly onPick: (picked: PickedHere) => void
  /** What is being placed goes into this cell. */
  readonly onPlace: (to: GridStep) => void
  /** The edits of one gesture. */
  readonly onEdit: (edits: readonly GridEditHere[]) => void
  /** Zooms into the nested section of a cell. */
  readonly onOpen: (step: GridStep) => void
}

/** What a cell of the grid in view starts placing: the grid area knows where that grid is in the song. */
export type PickedHere =
  | { readonly type: 'cell'; readonly from: GridStep; readonly name: string; readonly stays: boolean }
  | { readonly type: 'loop_for_cell'; readonly cell: GridStep; readonly label: string }

const noTimeline: readonly TimelineEntry[] = []

// The first column holds the track headers; sections follow.
const firstSectionColumn = 2

export const GridTable = ({
  grid,
  plan,
  enclosing,
  gridTempoAndKey,
  clips,
  ids,
  tracks,
  mix,
  audibleTrackIds,
  player,
  loopedSections,
  onToggleLoop,
  onMute,
  onSolo,
  onVolumeDraft,
  placing,
  onPick,
  onPlace,
  onEdit,
  onOpen,
}: GridTableProps) => {
  const editOnce = (edit: GridEditHere) => {
    onEdit([edit])
  }
  const actOnCell = ({ action, section, track }: { readonly action: CellAction; readonly section: Section; readonly track: Track }) => {
    const at = { sectionId: section.id, trackId: track.id }
    switch (action.type) {
      case 'clear':
        editOnce({ type: 'set_cell', ...at, content: { type: 'empty' } })
        return
      case 'nest':
        onEdit(editsToNest({ section, at, newId: ids }))
        return
      case 'loop':
        editOnce({ type: 'set_cell', ...at, content: { type: 'loop', fragmentId: action.fragmentId } })
        return
      case 'ask_loop':
        onPick({ type: 'loop_for_cell', cell: at, label: cellLabelOf({ grid, at }) })
        return
      case 'pick':
        onPick({ type: 'cell', from: at, name: contentNameOf({ plan, section, track }), stays: action.stays })
        return
      case 'place':
        onPlace(at)
        return
      case 'take':
        editOnce({ type: action.stays ? 'copy_cell' : 'move_cell', from: action.from, to: at })
        return
      case 'tweak':
        editOnce({ type: 'set_cell_tweak', ...at, tweak: action.tweak })
        return
    }
  }
  const scroller = useRef<HTMLDivElement>(null)
  // What was picked looks for a cell: the focus goes to the first one free, so the keyboard is already there.
  const placingKind = placing.type === 'fragment' || placing.type === 'cell' ? placing.type : 'nothing'
  useEffect(() => {
    if (placingKind !== 'nothing') firstTargetIn(scroller.current)?.focus()
  }, [placingKind])
  const timeline = player.state.type === 'playing' ? player.state.timeline : noTimeline
  useFollowPlayhead({ scroller, playing: timeline.length > 0 })
  const sectionsInView = useSectionsInView({ scroller, sectionIds: grid.sections.map(({ id }) => id) })
  // The cursor waits in a column while nothing plays.
  const parked = player.state.type === 'stopped' ? player.cursor : undefined
  const parkedColumn = parked === undefined ? -1 : grid.sections.findIndex(({ id }) => id === parked.sectionId)
  return (
    <>
      {grid.sections.length > 0 && grid.tracks.length > 0 ? (
        <SongOverview
          grid={grid}
          plan={plan}
          inView={sectionsInView.inView}
          timeline={timeline}
          positionSeconds={player.positionSeconds}
          parked={parked}
          onShow={sectionsInView.show}
          onSeek={(place) => {
            player.seek(place)
            sectionsInView.show(place.sectionId)
          }}
        />
      ) : null}
      <div ref={scroller} class="grid-scroll">
        <div
          class="song-grid"
          style={{ gridTemplateColumns: columnsFor(grid) }}
          onKeyDown={(event) => {
            if (moveAmongTargets({ grid: event.currentTarget, from: event.target, key: event.key })) event.preventDefault()
          }}
        >
          <div class="song-grid__corner" {...{ [stickyColumnAttribute]: '' }} />
          {grid.sections.map((section, sectionIndex) => (
            <SectionHeader
              key={section.id}
              section={section}
              follows={gridTempoAndKey}
              gridName={enclosing === undefined ? 'the song' : 'the nested grid'}
              place={{ index: sectionIndex, count: grid.sections.length }}
              activity={activityOf({ state: player.state, section })}
              playable={playsAnything(plan.filter(({ sectionId }) => sectionId === section.id))}
              exporting={player.exporting.type === 'rendering'}
              looping={loopedSections.has(section.id)}
              onToggleLoop={() => {
                onToggleLoop(section.id)
              }}
              onParams={(params) => {
                editOnce({ type: 'set_section_params', sectionId: section.id, params })
              }}
              onRepeat={(repeat) => {
                editOnce({ type: 'set_section_repeat', sectionId: section.id, repeat })
              }}
              onDuplicate={() => {
                editOnce({
                  type: 'duplicate_section',
                  sectionId: section.id,
                  copyId: ids(),
                  name: copyNameOf({ grid, name: section.name }),
                })
              }}
              onMove={(index) => {
                editOnce({ type: 'move_section', sectionId: section.id, index })
              }}
              onRemove={() => {
                editOnce({ type: 'remove_section', sectionId: section.id })
              }}
              onPlay={() => {
                player.play({ type: 'section', sectionId: section.id })
              }}
              onStop={player.stop}
              onExport={() => {
                player.exportWav({ scope: { type: 'section', sectionId: section.id }, fileName: wavFileName(section.name) })
              }}
            />
          ))}
          {/* New sections join at the end of the row of headers, new tracks at the foot of the column of tracks. */}
          <button
            type="button"
            class="button button--small song-grid__add song-grid__add--section"
            onClick={() => {
              editOnce({ type: 'add_section', sectionId: ids(), params: newSectionParams({ grid, enclosing }) })
            }}
          >
            + Section
          </button>
          {tracks.map((track, trackIndex) => (
            <Fragment key={track.id}>
              <TrackHeader
                track={track}
                thread={threadClass({ track, trackIndex })}
                muted={mix.muted.includes(track.id)}
                soloed={mix.soloed.includes(track.id)}
                silenced={!audibleTrackIds.includes(track.id)}
                onRename={(name) => {
                  editOnce({ type: 'rename_track', trackId: track.id, name })
                }}
                onMute={() => {
                  onMute(track.id)
                }}
                onSolo={() => {
                  onSolo(track.id)
                }}
                onVolumeDraft={(volume) => {
                  onVolumeDraft(track.id, volume)
                }}
                onVolume={(volume) => {
                  editOnce({ type: 'set_track_volume', trackId: track.id, volume })
                }}
                onRemove={() => {
                  editOnce({ type: 'remove_track', trackId: track.id })
                }}
              />
              {grid.sections.map((section) => (
                <GridCell
                  key={section.id}
                  label={`${track.name} in ${section.name}`}
                  at={{ sectionId: section.id, trackId: track.id }}
                  thread={threadClass({ track, trackIndex })}
                  silenced={!audibleTrackIds.includes(track.id)}
                  cell={cellAt({ section, trackId: track.id })}
                  plan={cellPlanAt({ plan, section, track })}
                  clips={clips}
                  target={targetOf({ placing, grid, section, track })}
                  onAction={(action) => {
                    actOnCell({ action, section, track })
                  }}
                  onOpen={() => {
                    onOpen({ sectionId: section.id, trackId: track.id })
                  }}
                  onSeek={(fraction) => {
                    player.seek(placeInColumn({ timeline, now: player.positionSeconds(), sectionId: section.id, fraction }))
                  }}
                />
              ))}
            </Fragment>
          ))}
          <button
            type="button"
            class="button button--small song-grid__add song-grid__add--track"
            onClick={() => {
              editOnce({ type: 'add_track', track: { id: ids(), name: newTrackName(grid), thread: freeThread(grid) } })
            }}
          >
            + Track
          </button>
          {timeline.flatMap((entry) => {
            // A section removed while it plays has no column: until the new rendering takes over, no line.
            const index = grid.sections.findIndex(({ id }) => id === entry.sectionId)
            return index < 0
              ? []
              : [
                  <Playhead
                    key={`${entry.sectionId} ${String(entry.pass)}`}
                    entry={entry}
                    column={firstSectionColumn + index}
                    rows={grid.tracks.length}
                    positionSeconds={player.positionSeconds}
                  />,
                ]
          })}
          {parked === undefined || parkedColumn < 0 ? null : (
            <ParkedPlayhead fraction={parked.fraction} column={firstSectionColumn + parkedColumn} rows={grid.tracks.length} />
          )}
        </div>
        <GridHint grid={grid} />
      </div>
    </>
  )
}

// Tracks, then a column per section, then the narrow one where a new section is added.
const columnsFor = (grid: Grid): string => {
  const sections =
    grid.sections.length === 0
      ? ''
      : `repeat(${String(grid.sections.length)}, minmax(var(--section-min-width), var(--section-max-width)))`
  return `var(--track-column) ${sections} max-content`
}

type CellPlanAtInput = { readonly plan: GridPlan; readonly section: Section; readonly track: Track }

const cellPlanAt = ({ plan, section, track }: CellPlanAtInput): CellPlan =>
  plan
    .find(({ sectionId }: SectionPlan) => sectionId === section.id)
    ?.tracks.find(({ trackId }) => trackId === track.id)?.cell ?? { type: 'silent' }

// What the cell holds, by name: the loop's, or what a nested section is called in its cell.
const contentNameOf = (input: CellPlanAtInput): string => {
  const cell = cellPlanAt(input)
  return cell.type === 'loop' && cell.source.type === 'fragment' ? cell.source.name : nameOfCell(cellAt({ section: input.section, trackId: input.track.id }))
}

const nameOfCell = (cell: Cell): string => (cell.type === 'section' ? 'the nested section' : 'the loop')

type TargetOfInput = { readonly placing: Placing; readonly grid: Grid; readonly section: Section; readonly track: Track }

// A loop of the library can go in any cell; a cell picked up, in any other; a cell that asks for a loop is where it will go.
const targetOf = ({ placing, grid, section, track }: TargetOfInput): CellTarget => {
  const at = { sectionId: section.id, trackId: track.id }
  const here = (step: GridStep) => step.sectionId === at.sectionId && step.trackId === at.trackId
  switch (placing.type) {
    case 'nothing':
      return { type: 'none' }
    case 'fragment':
      return { type: 'place', label: `Put ${placing.name} in ${cellLabelOf({ grid, at })}` }
    case 'cell':
      return here(placing.from)
        ? { type: 'source' }
        : { type: 'place', label: `${placing.stays ? 'Copy' : 'Move'} ${placing.name} to ${cellLabelOf({ grid, at })}` }
    case 'loop_for_cell':
      return here(placing.cell) ? { type: 'source' } : { type: 'none' }
  }
}

// --- one level down: the keyboard among the cells that take what is placed -------------------------------------

const targetSelector = `[${cellTargetAttribute}]`

// The first empty cell, or else the first cell: where a loop most likely goes.
const firstTargetIn = (root: HTMLElement | null): HTMLElement | undefined =>
  root?.querySelector<HTMLElement>(`.cell--empty ${targetSelector}`) ?? root?.querySelector<HTMLElement>(targetSelector) ?? undefined

type MoveAmongTargetsInput = { readonly grid: HTMLElement; readonly from: EventTarget | null; readonly key: string }

const arrowSteps: Readonly<Record<string, { readonly dx: number; readonly dy: number }>> = {
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
}

/**
 * An arrow key on a target moves the focus to the nearest target that way,
 * as they lie on the screen. True when it did.
 */
const moveAmongTargets = ({ grid, from, key }: MoveAmongTargetsInput): boolean => {
  const step = arrowSteps[key]
  if (step === undefined || !(from instanceof HTMLElement) || !from.matches(targetSelector)) return false
  const origin = centreOf(from)
  const ahead = [...grid.querySelectorAll<HTMLElement>(targetSelector)]
    .filter((target) => target !== from)
    .map((target) => {
      const centre = centreOf(target)
      return { target, along: (centre.x - origin.x) * step.dx + (centre.y - origin.y) * step.dy, across: Math.abs((centre.x - origin.x) * step.dy) + Math.abs((centre.y - origin.y) * step.dx) }
    })
    .filter(({ along, across }) => along > 0 && across < along)
    .sort((a, b) => a.along + a.across - (b.along + b.across))
  ahead[0]?.target.focus()
  return ahead.length > 0
}

const centreOf = (element: HTMLElement): { readonly x: number; readonly y: number } => {
  const box = element.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

type ActivityOfInput = { readonly state: PlayerState; readonly section: Section }

// What the section's own play button shows: it follows a play of this section, not of the whole song.
const activityOf = ({ state, section }: ActivityOfInput): SectionActivity =>
  state.type !== 'stopped' && state.scope.type === 'section' && state.scope.sectionId === section.id ? state.type : 'idle'

const GridHint = ({ grid }: { readonly grid: Grid }) => {
  if (grid.tracks.length > 0 && grid.sections.length > 0) return null
  return (
    <p class="grid-hint">
      {grid.tracks.length === 0 && grid.sections.length === 0
        ? 'Add a track and a section, then put loops from the library into the cells.'
        : grid.tracks.length === 0
          ? 'Add a track: tracks are the rows, one per instrument or layer.'
          : 'Add a section: sections are the columns, each with its bars, tempo and key.'}
    </p>
  )
}
