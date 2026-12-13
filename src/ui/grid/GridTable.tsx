// The grid itself: a header per section along the top, a header per track down
// the side, a cell where they cross. Every change goes out as a grid edit.

import { Fragment } from 'preact'
import { useRef } from 'preact/hooks'
import type { BrowserClips } from '../../adapters/audio/browserClips.ts'
import {
  cellAt,
  newSectionParams,
  newTrackName,
  type Grid,
  type GridStep,
  type Section,
  type SectionId,
  type SectionParams,
  type Track,
  type TrackId,
} from '../../domain/grid.ts'
import type { TrackMix } from '../../domain/mix.ts'
import { playsAnything, type CellPlan, type GridPlan, type SectionPlan, type TimelineEntry } from '../../domain/renderPlan.ts'
import { stickyColumnAttribute, useFollowPlayhead } from './followPlayhead.ts'
import { GridCell } from './GridCell.tsx'
import type { GridEditHere } from './gridEdits.ts'
import { Playhead } from './Playhead.tsx'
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
  readonly enclosing: SectionParams | undefined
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
  readonly onEdit: (edit: GridEditHere) => void
  /** Zooms into the nested section of a cell. */
  readonly onOpen: (step: GridStep) => void
}

const noTimeline: readonly TimelineEntry[] = []

// The first column holds the track headers; sections follow.
const firstSectionColumn = 2

export const GridTable = ({
  grid,
  plan,
  enclosing,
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
  onEdit,
  onOpen,
}: GridTableProps) => {
  const removeTrack = (track: Track) => {
    if (hasLoops({ grid, track }) && !confirm(`Remove ${track.name} and what is in its cells?`)) return
    onEdit({ type: 'remove_track', trackId: track.id })
  }
  const removeSection = (section: Section) => {
    if (Object.keys(section.cells).length > 0 && !confirm(`Remove ${section.name} and what is in its cells?`)) return
    onEdit({ type: 'remove_section', sectionId: section.id })
  }
  const scroller = useRef<HTMLDivElement>(null)
  const timeline = player.state.type === 'playing' ? player.state.timeline : noTimeline
  useFollowPlayhead({ scroller, playing: timeline.length > 0 })
  const sectionsInView = useSectionsInView({ scroller, sectionIds: grid.sections.map(({ id }) => id) })
  return (
    <>
      {grid.sections.length > 0 && grid.tracks.length > 0 ? (
        <SongOverview
          grid={grid}
          plan={plan}
          inView={sectionsInView.inView}
          timeline={timeline}
          positionSeconds={player.positionSeconds}
          onShow={sectionsInView.show}
        />
      ) : null}
      <div ref={scroller} class="grid-scroll">
        <div class="song-grid" style={{ gridTemplateColumns: columnsFor(grid) }}>
          <div class="song-grid__corner" {...{ [stickyColumnAttribute]: '' }} />
          {grid.sections.map((section) => (
            <SectionHeader
              key={section.id}
              section={section}
              activity={activityOf({ state: player.state, section })}
              playable={playsAnything(plan.filter(({ sectionId }) => sectionId === section.id))}
              exporting={player.exporting.type === 'rendering'}
              looping={loopedSections.has(section.id)}
              onToggleLoop={() => {
                onToggleLoop(section.id)
              }}
              onParams={(params) => {
                onEdit({ type: 'set_section_params', sectionId: section.id, params })
              }}
              onRemove={() => {
                removeSection(section)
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
              onEdit({ type: 'add_section', sectionId: ids(), params: newSectionParams({ grid, enclosing }) })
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
                  onEdit({ type: 'rename_track', trackId: track.id, name })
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
                  onEdit({ type: 'set_track_volume', trackId: track.id, volume })
                }}
                onRemove={() => {
                  removeTrack(track)
                }}
              />
              {grid.sections.map((section) => (
                <GridCell
                  key={section.id}
                  label={`${track.name} in ${section.name}`}
                  thread={threadClass({ track, trackIndex })}
                  silenced={!audibleTrackIds.includes(track.id)}
                  cell={cellAt({ section, trackId: track.id })}
                  plan={cellPlanAt({ plan, section, track })}
                  clips={clips}
                  onSet={(content) => {
                    onEdit({ type: 'set_cell', sectionId: section.id, trackId: track.id, content })
                  }}
                  onOpen={() => {
                    onOpen({ sectionId: section.id, trackId: track.id })
                  }}
                />
              ))}
            </Fragment>
          ))}
          <button
            type="button"
            class="button button--small song-grid__add song-grid__add--track"
            onClick={() => {
              onEdit({ type: 'add_track', track: { id: ids(), name: newTrackName(grid), thread: freeThread(grid) } })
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
                    key={entry.sectionId}
                    entry={entry}
                    column={firstSectionColumn + index}
                    rows={grid.tracks.length}
                    positionSeconds={player.positionSeconds}
                  />,
                ]
          })}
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

const hasLoops = ({ grid, track }: { readonly grid: Grid; readonly track: Track }): boolean =>
  grid.sections.some((section) => cellAt({ section, trackId: track.id }).type !== 'empty')

type CellPlanAtInput = { readonly plan: GridPlan; readonly section: Section; readonly track: Track }

const cellPlanAt = ({ plan, section, track }: CellPlanAtInput): CellPlan =>
  plan
    .find(({ sectionId }: SectionPlan) => sectionId === section.id)
    ?.tracks.find(({ trackId }) => trackId === track.id)?.cell ?? { type: 'silent' }

type ActivityOfInput = { readonly state: PlayerState; readonly section: Section }

// What the section's own play button shows: it follows a play of this section, not of the whole song.
const activityOf = ({ state, section }: ActivityOfInput): SectionActivity =>
  state.type !== 'stopped' && state.scope.type === 'section' && state.scope.sectionId === section.id ? state.type : 'idle'

const GridHint = ({ grid }: { readonly grid: Grid }) => {
  if (grid.tracks.length > 0 && grid.sections.length > 0) return null
  return (
    <p class="grid-hint">
      {grid.tracks.length === 0 && grid.sections.length === 0
        ? 'Add a track and a section, then drag loops from the library into the cells.'
        : grid.tracks.length === 0
          ? 'Add a track: tracks are the rows, one per instrument or layer.'
          : 'Add a section: sections are the columns, each with its bars, tempo and key.'}
    </p>
  )
}
