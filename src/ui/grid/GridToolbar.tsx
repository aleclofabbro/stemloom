// Above the grid, on one line (two on a phone: the transport gets its own): where the view is (breadcrumbs out
// of nested sections), the Compose panel's switch, and the transport for the
// whole grid in view: its tempo and key (the song's, or a nested grid's, which
// follows the section that holds it until set), the clock, play or stop,
// export, and the render of the song by ElevenMusic.

import type { Ref } from 'preact'
import { useRef } from 'preact/hooks'
import { inheritedParams, type Breadcrumb, type GridParams, type GridPath, type TempoAndKey } from '../../domain/grid.ts'
import { secondsOfPlace } from '../../domain/cursor.ts'
import { planSeconds, playsAnything, timelineOf, type GridPlan } from '../../domain/renderPlan.ts'
import { formatClock } from '../format.ts'
import { useAnimationFrame } from '../shell/useAnimationFrame.ts'
import type { GridPlayer } from './useGridPlayer.ts'
import { setsItsOwn, TempoKeyFields } from './TempoKeyFields.tsx'
import { wavFileName } from './wavFileName.ts'

/** The tempo and key of the grid in view, what its sections follow. */
export type GridParamsHere = {
  readonly params: GridParams
  /** What the grid follows where it sets nothing, as that plays. */
  readonly within: TempoAndKey
  /** For a nested grid, the name of the section that holds it; none for the song. */
  readonly enclosingName: string | undefined
  /** Only what changed. */
  readonly onParams: (params: Partial<GridParams>) => void
}

type GridToolbarProps = {
  readonly crumbs: readonly Breadcrumb[]
  readonly gridParams: GridParamsHere
  readonly plan: GridPlan
  readonly player: GridPlayer
  /** Opens "Render with ElevenMusic" for the grid in view. */
  readonly onRender: () => void
  /** Whether the Compose panel is open. */
  readonly composing: boolean
  readonly onToggleCompose: () => void
  readonly onNavigate: (path: GridPath) => void
  /** The Play button, for the grid area to hand the focus to. */
  readonly playRef: Ref<HTMLButtonElement>
}

export const GridToolbar = ({
  crumbs,
  gridParams,
  plan,
  player,
  onRender,
  composing,
  onToggleCompose,
  onNavigate,
  playRef,
}: GridToolbarProps) => {
  const here = crumbs.at(-1)?.label ?? 'Song'
  // Stop only for the song itself: a section playing on its own keeps its Stop in its header.
  const idle = player.state.type === 'stopped' || player.state.scope.type !== 'song'
  const playable = playsAnything(plan)
  return (
    <div class="grid-toolbar">
      <Breadcrumbs crumbs={crumbs} onNavigate={onNavigate} />
      <button
        type="button"
        class={`button ${composing ? 'button--tonal' : 'button--soft'}`}
        aria-expanded={composing}
        title="A random song from the library, to start from"
        onClick={onToggleCompose}
      >
        Compose
        <span class={`caret${composing ? ' is-open' : ''}`} aria-hidden="true" />
      </button>
      <div class="transport">
        <GridParamsFields {...gridParams} />
        <TransportStatus player={player} plan={plan} />
        <button
          ref={playRef}
          type="button"
          class="button button--primary"
          disabled={idle && !playable}
          title={playable ? 'Every section, in order' : 'Nothing to play yet: put a loop in a cell.'}
          onClick={() => {
            if (idle) player.play({ type: 'song' })
            else player.stop()
          }}
        >
          <span class={idle ? 'icon-play' : 'icon-stop'} aria-hidden="true" />
          {idle ? 'Play' : 'Stop'}
        </button>
        <button
          type="button"
          class="button button--tonal"
          disabled={!playable || player.exporting.type === 'rendering'}
          aria-label="Export WAV"
          title="The mix of every section, as you hear it: muted tracks are left out."
          onClick={() => {
            player.exportWav({ scope: { type: 'song' }, fileName: wavFileName(here) })
          }}
        >
          <span>
            <span class="transport__export-word">Export </span>WAV
          </span>
        </button>
        <button
          type="button"
          class="button button--soft"
          disabled={!playable}
          aria-label="Render with ElevenMusic"
          aria-haspopup="dialog"
          title={
            playable
              ? 'The whole song played again by the ElevenMusic model, with real transitions between sections. Asks before spending credits.'
              : 'Nothing to render yet: put a loop in a cell.'
          }
          onClick={onRender}
        >
          <span>
            Render
            <span class="transport__render-words">
              <span class="transport__render-with"> with</span> ElevenMusic
            </span>
          </span>
        </button>
      </div>
    </div>
  )
}

// The song sets its own; a nested grid follows the section that holds it, until set, and can go back to it.
const GridParamsFields = ({ params, within, enclosingName, onParams }: GridParamsHere) => (
  <div class="grid-params numeric" role="group" aria-label={enclosingName === undefined ? 'Tempo and key of the song' : 'Tempo and key of this grid'}>
    <TempoKeyFields
      params={params}
      within={within}
      from={enclosingName ?? 'the default'}
      of={enclosingName === undefined ? 'the song' : 'this grid'}
      onParams={onParams}
    />
    {enclosingName !== undefined && setsItsOwn(params) ? (
      <button
        type="button"
        class="button button--soft button--small"
        title={`Its tempo and key go back to those of ${enclosingName}, and change with them`}
        onClick={() => {
          onParams(inheritedParams)
        }}
      >
        Follow {enclosingName}
      </button>
    ) : null}
  </div>
)

type BreadcrumbsProps = Pick<GridToolbarProps, 'crumbs' | 'onNavigate'>

// The whole path where there is room for it; on a narrow screen, one step up and the name of where you are.
const Breadcrumbs = ({ crumbs, onNavigate }: BreadcrumbsProps) => {
  const parent = crumbs.at(-2)
  return (
    <nav class="crumbs" aria-label="Where you are in the song">
      {parent === undefined ? null : (
        <button
          type="button"
          class="crumbs__up"
          aria-label={`Up to ${parent.label}`}
          title={`Up to ${parent.label}`}
          onClick={() => {
            onNavigate(parent.path)
          }}
        >
          <span aria-hidden="true">‹</span>
        </button>
      )}
      {crumbs.map((crumb, index) =>
        index === crumbs.length - 1 ? (
          <span key={index} class="crumbs__here" aria-current="location" title={crumb.label}>
            {crumb.label}
          </span>
        ) : (
          <button
            key={index}
            type="button"
            class="crumbs__link"
            title={crumb.label}
            onClick={() => {
              onNavigate(crumb.path)
            }}
          >
            <span class="crumbs__label">{crumb.label}</span>
          </button>
        ),
      )}
    </nav>
  )
}

type TransportStatusProps = { readonly player: GridPlayer; readonly plan: GridPlan }

const TransportStatus = ({ player, plan }: TransportStatusProps) => {
  const seconds = planSeconds(plan)
  if (player.state.type === 'rendering' || player.exporting.type === 'rendering')
    return (
      <span class="status status--running" role="status">
        <span class="spinner" aria-hidden="true" />
        <span class="status__text">{player.exporting.type === 'rendering' ? 'Exporting…' : 'Rendering…'}</span>
      </span>
    )
  return player.state.type === 'playing' ? (
    <PlayingClock
      positionSeconds={player.positionSeconds}
      seconds={player.state.timeline.reduce((total, entry) => total + entry.seconds, 0)}
    />
  ) : (
    <IdleClock player={player} plan={plan} seconds={seconds} />
  )
}

type IdleClockProps = TransportStatusProps & { readonly seconds: number }

// The length of the song; with the cursor put somewhere, where the song would start from, too.
const IdleClock = ({ player, plan, seconds }: IdleClockProps) => {
  const at = player.cursor === undefined ? undefined : secondsOfPlace({ timeline: timelineOf(plan), place: player.cursor })
  return at?.type === 'at' ? (
    <span class="transport__clock transport__clock--idle numeric" title="Where play starts (Home: the start), of the length of every section">
      <span class="transport__elapsed">{formatClock(Math.floor(at.seconds))}</span>
      <span class="transport__total"> / {formatClock(seconds)}</span>
    </span>
  ) : (
    <span class="transport__clock transport__clock--idle numeric" title="Length of every section, in order">
      {formatClock(seconds)}
    </span>
  )
}

type PlayingClockProps = {
  readonly positionSeconds: () => number | undefined
  /** The length of what plays: the song, or a section on its own. */
  readonly seconds: number
}

/** "0:12 / 1:09": how far the play is, counted on the audio clock. */
const PlayingClock = ({ positionSeconds, seconds }: PlayingClockProps) => {
  const elapsed = useRef<HTMLSpanElement>(null)
  useAnimationFrame({
    active: true,
    draw: () => {
      const text = formatClock(Math.floor(positionSeconds() ?? 0))
      if (elapsed.current !== null && elapsed.current.textContent !== text) elapsed.current.textContent = text
    },
  })
  return (
    <span class="transport__clock numeric" title="Played so far, of the length of what plays">
      <span ref={elapsed} class="transport__elapsed">
        0:00
      </span>
      <span class="transport__total"> / {formatClock(seconds)}</span>
    </span>
  )
}
