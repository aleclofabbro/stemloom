// The song as a grid of tracks × sections, with its player. The view can zoom
// into a nested section: the same grid, one level down, with breadcrumbs back.
// Compose opens a panel that replaces the song with a random one; a song not
// started yet shows where to start instead of an empty grid.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { editGrid } from '../../app/editGrid.ts'
import { lacksDemoLoops } from '../../app/demoPack.ts'
import { breadcrumbsOf, enclosingSectionAt, gridAt, isEmptyGrid, type GridPath } from '../../domain/grid.ts'
import { audibleTrackIds, openMix, toggleMute, toggleSolo } from '../../domain/mix.ts'
import { planGrid } from '../../domain/renderPlan.ts'
import { ComposePanel } from '../compose/ComposePanel.tsx'
import { useComposer } from '../compose/useComposer.ts'
import { genresIn } from '../library/filterForm.ts'
import { explainGridEditProblem } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Notice } from '../shell/notice.ts'
import type { GridEditHere } from './gridEdits.ts'
import { GridStart } from './GridStart.tsx'
import { GridTable } from './GridTable.tsx'
import { GridToolbar } from './GridToolbar.tsx'
import { useGridPlayer } from './useGridPlayer.ts'

type GridAreaProps = { readonly session: ProjectSession; readonly onNotice: (notice: Notice) => void }

const songPath: GridPath = []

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
  const audible = useMemo(() => audibleTrackIds({ trackIds: grid.tracks.map(({ id }) => id), mix }), [grid, mix])
  const player = useGridPlayer({ renderer: session.renderer, plan, audibleTrackIds: audible, onNotice })
  const crumbs = breadcrumbsOf({ grid: song, path })

  const edit = async (here: GridEditHere) => {
    const result = await editGrid({ ports: session.ports, song, edit: { ...here, path } })
    if (result.type === 'ok') session.record([result.value])
    else onNotice({ type: 'error', text: explainGridEditProblem(result.error) })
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
          mix={mix}
          audibleTrackIds={audible}
          player={player}
          onMute={(trackId) => {
            setMix((current) => toggleMute({ mix: current, trackId }))
          }}
          onSolo={(trackId) => {
            setMix((current) => toggleSolo({ mix: current, trackId }))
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
