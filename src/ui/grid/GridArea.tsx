// The song as a grid of tracks × sections, with its player. The view can zoom
// into a nested section: the same grid, one level down, with breadcrumbs back
// and the level in the address. Compose opens a panel that replaces the grid
// in view with a random one; a song not started yet shows where to start
// instead of an empty grid. A loop picked in the library, or a cell picked
// here, is put down by pressing cells; Escape puts it back, closes Compose,
// then goes up a level. Home takes the cursor back to the start.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { editGrid } from '../../app/editGrid.ts'
import { lacksDemoLoops } from '../../app/demoPack.ts'
import {
  breadcrumbsOf,
  enclosingSectionAt,
  gridAt,
  gridTempoAndKeyOf,
  isEmptyGrid,
  surroundingsAt,
  type GridEdit,
  type GridPath,
  type GridStep,
  type SectionId,
  type TrackId,
} from '../../domain/grid.ts'
import { audibleTrackIds, openMix, toggleMute, toggleSolo, trackGainsOf } from '../../domain/mix.ts'
import { planBars, planGrid, playsAnything } from '../../domain/renderPlan.ts'
import { ComposePanel } from '../compose/ComposePanel.tsx'
import type { Generator } from '../generator.ts'
import { useComposer } from '../compose/useComposer.ts'
import { genresIn, type FilterForm } from '../library/filterForm.ts'
import { explainGridEditProblem, explainNestedContext } from '../messages.ts'
import { explainPlacing, placingNothing, type Placing } from '../placing.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { RenderDialog } from '../render/RenderDialog.tsx'
import { useSongRender } from '../render/useSongRender.ts'
import { noNotice, type Notice } from '../shell/notice.ts'
import { songRegionId } from '../shell/regions.ts'
import { typesText } from '../shell/transport.ts'
import type { Steps } from '../steps/useSteps.ts'
import { tipAfterEdit, tipAfterListening } from '../../domain/tips.ts'
import { TipLine } from '../tips/TipLine.tsx'
import { hasKeyboard, useTips } from '../tips/useTips.ts'
import { lossOf, type GridEditHere } from './gridEdits.ts'
import { GridStart } from './GridStart.tsx'
import { VideoInvite } from '../video/VideoInvite.tsx'
import { GridTable } from './GridTable.tsx'
import { GridToolbar } from './GridToolbar.tsx'
import { hashOfPath, useGridPathInUrl } from './pathInUrl.ts'
import { useGridPlayer } from './useGridPlayer.ts'

type GridAreaProps = {
  readonly session: ProjectSession
  /** Who renders the song: ElevenMusic with a key, the free preview without. */
  readonly generator: Generator
  readonly steps: Steps
  readonly placing: Placing
  readonly onPlacing: (placing: Placing) => void
  readonly onNotice: (notice: Notice) => void
  /** The library's filter: what Compose composes from. */
  readonly filterForm: FilterForm
  readonly onFilterForm: (form: FilterForm) => void
}

const songPath: GridPath = []

const sectionsLoopByDefault = true

export const GridArea = ({ session, generator, steps, placing, onPlacing, onNotice, filterForm, onFilterForm }: GridAreaProps) => {
  const { song, library } = session.project
  const tips = useTips()
  const { path: askedPath, go } = useGridPathInUrl()
  const [composing, setComposing] = useState(false)
  // A path that leads nowhere any more (another project was opened, a step was undone) shows the song.
  const nested = gridAt({ grid: song, path: askedPath })
  const path = nested === undefined ? songPath : askedPath
  const grid = nested ?? song
  // What the grid in view inherits its tempo and key from: the section that holds it, or nothing for the song.
  const within = useMemo(() => surroundingsAt({ grid: song, path }), [song, path])
  const plan = useMemo(() => planGrid({ grid, within, library }), [grid, within, library])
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
  const render = useSongRender({
    session,
    generator,
    grid,
    within,
    from: crumbs.at(-1)?.label ?? 'Song',
    gridPlan: plan,
    trackGains,
    onNotice,
  })

  // One gesture, one step: its edits are recorded together. What it took away is said, with the way back.
  const edit = async (heres: readonly GridEditHere[]) => {
    const [first] = heres
    const loss = first === undefined ? undefined : lossOf({ grid, edit: first })
    const edits = heres.map(({ below, ...here }): GridEdit => ({ ...here, path: [...path, ...(below ?? [])] }))
    const result = await editGrid({ ports: session.ports, song, edits })
    // An edit that went through answers whatever an earlier one was told.
    if (result.type === 'ok') {
      session.record(result.value)
      onNotice(loss === undefined ? noNotice : { type: 'info', text: loss, action: { label: 'Undo', run: steps.undo } })
      // What took something away has said "Undo" itself; a volume is not worth a tip.
      if (first !== undefined && loss === undefined && first.type !== 'set_track_volume') tips.offer(tipAfterEdit(first.type))
    } else onNotice({ type: 'error', text: explainGridEditProblem(result.error) })
    heres.forEach((here) => {
      if (here.type !== 'set_track_volume') return
      const { trackId } = here
      setDraftVolumes((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== trackId)))
    })
  }
  // Another level is another grid: what played stops, and a cell picked up in the one left is put back.
  const level = hashOfPath(path)
  const wasLevel = useRef(level)
  useEffect(() => {
    if (wasLevel.current === level) return
    wasLevel.current = level
    player.stop()
    player.rewind()
    if (placing.type === 'cell') onPlacing(placingNothing)
  }, [level])

  // What is being placed goes into the cell pressed: a loop of the library stays in hand for the next cell, a cell is put down once.
  const place = (to: GridStep) => {
    if (placing.type === 'fragment')
      void edit([{ type: 'set_cell', ...to, content: { type: 'loop', fragmentId: placing.fragmentId } }])
    if (placing.type !== 'cell') return
    void edit([{ type: placing.stays ? 'copy_cell' : 'move_cell', from: placing.from, to }])
    onPlacing(placingNothing)
  }

  const here = crumbs.at(-1)
  const enclosing = enclosingSectionAt({ grid: song, path })
  const composer = useComposer({
    session,
    path,
    enclosing,
    // The grid is new: Reshuffle stays at hand.
    onComposed: () => {
      setComposing(true)
    },
    onNotice,
    filterForm,
    onFilterForm,
  })
  // A song that has just started takes the focus to Play: the press that made it is followed by the one that sounds it.
  const playRef = useRef<HTMLButtonElement>(null)
  const started = !isEmptyGrid(song)
  const wasStarted = useRef(started)
  useEffect(() => {
    if (started && !wasStarted.current) playRef.current?.focus()
    wasStarted.current = started
  }, [started])
  // Tips, each at its moment. A song to look at: what a cell is, and what a nested one is.
  const playable = playsAnything(plan)
  const showsNested = grid.sections.some(({ cells }) => Object.values(cells).some((cell) => cell.type === 'section'))
  useEffect(() => {
    if (playable) tips.offer('song')
    if (showsNested) tips.offer('nested')
  }, [playable, showsNested, tips.round])
  // The song plays: the space bar. It stops: how to change it, then what Render is for.
  const songSounds = player.state.type === 'playing' && player.state.scope.type === 'song'
  const songSounded = useRef(false)
  useEffect(() => {
    if (songSounds && hasKeyboard()) tips.offer('space')
    if (!songSounds && songSounded.current) tips.offer(tipAfterListening(tips.seen))
    songSounded.current = songSounds
  }, [songSounds])
  const closeCompose = () => {
    composer.cancel()
    setComposing(false)
  }

  // Escape steps back from the nearest thing: what is being placed, then Compose, then the nested section in view.
  const escape = () => {
    if (placing.type !== 'nothing') onPlacing(placingNothing)
    else if (composer.state.type === 'confirming') composer.cancel()
    else if (composing) closeCompose()
    else if (path.length > 0) go(path.slice(0, -1))
  }
  const latestEscape = useRef(escape)
  latestEscape.current = escape
  const latestRewind = useRef(player.rewind)
  latestRewind.current = player.rewind
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A menu, a sheet or a field that used the key has said so; a field being typed in keeps it.
      if (event.defaultPrevented || typesText(event.target)) return
      if (event.key === 'Escape') latestEscape.current()
      if (event.key === 'Home' && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
        event.preventDefault()
        latestRewind.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
    }
  }, [])

  return (
    <section id={songRegionId} class="grid-area" aria-label="Song" tabIndex={-1}>
      <GridToolbar
        crumbs={crumbs}
        gridParams={{
          params: grid.params,
          within,
          enclosingName: enclosing?.name,
          onParams: (params) => {
            void edit([{ type: 'set_grid_params', params }])
          },
        }}
        plan={plan}
        player={player}
        onRender={() => {
          player.stop()
          render.open()
        }}
        composing={composing}
        onToggleCompose={() => {
          if (composing) closeCompose()
          else setComposing(true)
        }}
        onNavigate={go}
        playRef={playRef}
      />
      {composing ? (
        <ComposePanel
          composer={composer}
          genres={genresIn(library)}
          gridIsEmpty={isEmptyGrid(grid)}
          nestedIn={path.length === 0 ? undefined : here?.label}
        />
      ) : null}
      {enclosing === undefined ? null : (
        <p class="nested-context hint">{explainNestedContext({ enclosing, bars: planBars(plan) })}</p>
      )}
      <TipLine />
      {placing.type === 'nothing' ? null : (
        <div class="placing" role="status">
          <span class="placing__text">{explainPlacing(placing)}</span>
          <button
            type="button"
            class="button button--tonal button--small"
            title="Escape does the same"
            onClick={() => {
              onPlacing(placingNothing)
            }}
          >
            {placing.type === 'fragment' ? 'Done' : 'Cancel'}
          </button>
        </div>
      )}
      {/* On the start screen only, and never beside a tip: once a song is there, the line under the toolbar is theirs. */}
      {isEmptyGrid(song) ? <VideoInvite waiting={tips.showing !== undefined} /> : null}
      {isEmptyGrid(song) ? (
        <GridStart composer={composer} libraryIsEmpty={library.length === 0} canAddDemoLoops={lacksDemoLoops(library)} />
      ) : (
        <GridTable
          grid={grid}
          plan={plan}
          enclosing={enclosing}
          gridTempoAndKey={gridTempoAndKeyOf({ grid, within })}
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
          placing={placing}
          onPick={(picked) => {
            onPlacing({ ...picked, path })
          }}
          onPlace={place}
          onEdit={(edits) => {
            void edit(edits)
          }}
          onOpen={(step) => {
            go([...path, step])
          }}
        />
      )}
      <RenderDialog render={render} clips={session.clips} />
    </section>
  )
}
