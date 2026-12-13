// The song as a grid of tracks × sections, with its player. The view can zoom
// into a nested section: the same grid, one level down, with breadcrumbs back.
// Compose opens a panel that replaces the song with a random one; a song not
// started yet shows where to start instead of an empty grid.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { editGrid } from '../../app/editGrid.ts'
import { lacksDemoLoops } from '../../app/demoPack.ts'
import {
  breadcrumbsOf,
  enclosingSectionAt,
  gridAt,
  isEmptyGrid,
  type GridPath,
  type SectionId,
  type TrackId,
} from '../../domain/grid.ts'
import { audibleTrackIds, openMix, toggleMute, toggleSolo, trackGainsOf } from '../../domain/mix.ts'
import { planGrid } from '../../domain/renderPlan.ts'
import { ComposePanel } from '../compose/ComposePanel.tsx'
import { useComposer } from '../compose/useComposer.ts'
import { genresIn } from '../library/filterForm.ts'
import { explainGridEditProblem } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { noNotice, type Notice } from '../shell/notice.ts'
import type { GridEditHere } from './gridEdits.ts'
import { GridStart } from './GridStart.tsx'
import { GridTable } from './GridTable.tsx'
import { GridToolbar } from './GridToolbar.tsx'
import { useGridPlayer } from './useGridPlayer.ts'

type GridAreaProps = { readonly session: ProjectSession; readonly onNotice: (notice: Notice) => void }

const songPath: GridPath = []

const sectionsLoopByDefault = true

export const GridArea = ({ session, onNotice }: GridAreaProps) => {
  const { song, library } = session.project
  const [askedPath, setAskedPath] = useState(songPath)
  const [composing, setComposing] = useState(false)
  // A path that leads nowhere any more (another project was opened) shows the song.
  const nested = gridAt({ grid: song, path: askedPath })
  const path = nested === undefined ? songPath : askedPath
  const grid = nested ?? song
  const plan = useMemo(() => planGrid({ grid, library }), [grid, library])
  const [mix, setMix] = useState(openMix)
  // A volume being dragged: heard at once, recorded when it is let go.
  const [draftVolumes, setDraftVolumes] = useState<Readonly<Record<TrackId, number>>>({})
  const tracks = useMemo(
    () => grid.tracks.map((track) => ({ ...track, volume: draftVolumes[track.id] ?? track.volume })),
    [grid, draftVolumes],
  )
  const audible = useMemo(() => audibleTrackIds({ trackIds: grid.tracks.map(({ id }) => id), mix }), [grid, mix])
  const trackGains = useMemo(() => trackGainsOf({ tracks, mix }), [tracks, mix])
  // A section played on its own loops unless told not to: this is an app of loops.
  const [loopChoices, setLoopChoices] = useState<Readonly<Record<SectionId, boolean>>>({})
  const loopedSections = useMemo(
    () => new Set(grid.sections.filter(({ id }) => loopChoices[id] ?? sectionsLoopByDefault).map(({ id }) => id)),
    [grid, loopChoices],
  )
  const player = useGridPlayer({ renderer: session.renderer, plan, trackGains, loopedSections, onNotice })
  const crumbs = breadcrumbsOf({ grid: song, path })

  const edit = async (here: GridEditHere) => {
    const result = await editGrid({ ports: session.ports, song, edit: { ...here, path } })
    // An edit that went through answers whatever an earlier one was told.
    if (result.type === 'ok') {
      session.record([result.value])
      onNotice(noNotice)
    } else onNotice({ type: 'error', text: explainGridEditProblem(result.error) })
    if (here.type === 'set_track_volume') {
      const { trackId } = here
      setDraftVolumes((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== trackId)))
    }
  }
  const open = (next: GridPath) => {
    player.stop()
    setAskedPath(next)
  }
  const composer = useComposer({
    session,
    // The song is new: back to its top, with Reshuffle at hand.
    onComposed: () => {
      open(songPath)
      setComposing(true)
    },
    onNotice,
  })
  // A song that has just started takes the focus to Play: the press that made it is followed by the one that sounds it.
  const playRef = useRef<HTMLButtonElement>(null)
  const started = !isEmptyGrid(song)
  const wasStarted = useRef(started)
  useEffect(() => {
    if (started && !wasStarted.current) playRef.current?.focus()
    wasStarted.current = started
  }, [started])
  const closeCompose = () => {
    composer.cancel()
    setComposing(false)
  }

  return (
    <section class="grid-area" aria-label="Song">
      <GridToolbar
        crumbs={crumbs}
        plan={plan}
        player={player}
        composing={composing}
        onToggleCompose={() => {
          if (composing) closeCompose()
          else setComposing(true)
        }}
        onNavigate={open}
        playRef={playRef}
      />
      {composing ? (
        <ComposePanel composer={composer} genres={genresIn(library)} songIsEmpty={isEmptyGrid(song)} />
      ) : null}
      {isEmptyGrid(song) ? (
        <GridStart composer={composer} libraryIsEmpty={library.length === 0} canAddDemoLoops={lacksDemoLoops(library)} />
      ) : (
        <GridTable
          grid={grid}
          plan={plan}
          enclosing={enclosingSectionAt({ grid: song, path })}
          clips={session.clips}
          ids={session.ports.newId}
          tracks={tracks}
          mix={mix}
          audibleTrackIds={audible}
          player={player}
          loopedSections={loopedSections}
          onToggleLoop={(sectionId) => {
            setLoopChoices((current) => ({ ...current, [sectionId]: !loopedSections.has(sectionId) }))
          }}
          onMute={(trackId) => {
            setMix((current) => toggleMute({ mix: current, trackId }))
          }}
          onSolo={(trackId) => {
            setMix((current) => toggleSolo({ mix: current, trackId }))
          }}
          onVolumeDraft={(trackId, volume) => {
            setDraftVolumes((current) => ({ ...current, [trackId]: volume }))
          }}
          onEdit={(here) => {
            void edit(here)
          }}
          onOpen={(step) => {
            open([...path, step])
          }}
        />
      )}
    </section>
  )
}
