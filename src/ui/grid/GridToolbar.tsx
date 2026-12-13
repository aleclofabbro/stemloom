// Above the grid: where the view is (breadcrumbs out of nested sections), the
// Compose panel's switch, and the transport for the whole grid in view: play,
// stop, export.

import type { Ref } from 'preact'
import type { Breadcrumb, GridPath } from '../../domain/grid.ts'
import { planSeconds, playsAnything, type GridPlan } from '../../domain/renderPlan.ts'
import { formatClock } from '../format.ts'
import type { GridPlayer } from './useGridPlayer.ts'
import { wavFileName } from './wavFileName.ts'

type GridToolbarProps = {
  readonly crumbs: readonly Breadcrumb[]
  readonly plan: GridPlan
  readonly player: GridPlayer
  /** Whether the Compose panel is open. */
  readonly composing: boolean
  readonly onToggleCompose: () => void
  readonly onNavigate: (path: GridPath) => void
  /** The Play button, for the grid area to hand the focus to. */
  readonly playRef: Ref<HTMLButtonElement>
}

export const GridToolbar = ({
  crumbs,
  plan,
  player,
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
        {composing ? 'Close' : 'Compose'}
      </button>
      <div class="transport">
        <TransportStatus player={player} seconds={planSeconds(plan)} />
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
          title="The mix of every section, as you hear it: muted tracks are left out."
          onClick={() => {
            player.exportWav({ scope: { type: 'song' }, fileName: wavFileName(here) })
          }}
        >
          Export WAV
        </button>
      </div>
    </div>
  )
}

type BreadcrumbsProps = Pick<GridToolbarProps, 'crumbs' | 'onNavigate'>

const Breadcrumbs = ({ crumbs, onNavigate }: BreadcrumbsProps) => (
  <nav class="crumbs" aria-label="Where you are in the song">
    {crumbs.map((crumb, index) =>
      index === crumbs.length - 1 ? (
        <span key={index} class="crumbs__here" aria-current="location">
          {crumb.label}
        </span>
      ) : (
        <button
          key={index}
          type="button"
          class="crumbs__link"
          onClick={() => {
            onNavigate(crumb.path)
          }}
        >
          {crumb.label}
        </button>
      ),
    )}
  </nav>
)

type TransportStatusProps = { readonly player: GridPlayer; readonly seconds: number }

const TransportStatus = ({ player, seconds }: TransportStatusProps) => {
  if (player.state.type === 'rendering' || player.exporting.type === 'rendering')
    return (
      <span class="status status--running" role="status">
        <span class="spinner" aria-hidden="true" />
        {player.exporting.type === 'rendering' ? 'Exporting…' : 'Rendering…'}
      </span>
    )
  return <span class="transport__length numeric">{formatClock(seconds)}</span>
}
