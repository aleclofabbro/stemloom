// Playing and exporting the grid in view: the plan is rendered first (fitted
// loops are kept, so a second play starts at once), then scheduled on the
// audio clock or written to a WAV file.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { tryit } from 'radashi'
import type { GridRenderer, LeftOutLoop } from '../../adapters/audio/gridRenderer.ts'
import { createSongPlayer } from '../../adapters/audio/songPlayer.ts'
import { exportMix } from '../../app/exportMix.ts'
import type { TrackId } from '../../domain/grid.ts'
import { sectionsInScope, timelineOf, type GridPlan, type PlayScope, type TimelineEntry } from '../../domain/renderPlan.ts'
import { explainLeftOut } from '../messages.ts'
import type { Notice } from '../shell/notice.ts'
import { saveFile } from '../shell/saveFile.ts'

export type PlayerState =
  | { readonly type: 'stopped' }
  | { readonly type: 'rendering'; readonly scope: PlayScope }
  | { readonly type: 'playing'; readonly scope: PlayScope; readonly timeline: readonly TimelineEntry[] }

export type ExportState = { readonly type: 'idle' } | { readonly type: 'rendering'; readonly scope: PlayScope }

export type ExportWavInput = { readonly scope: PlayScope; readonly fileName: string }

export type GridPlayer = {
  readonly state: PlayerState
  readonly exporting: ExportState
  readonly play: (scope: PlayScope) => void
  readonly stop: () => void
  readonly exportWav: (input: ExportWavInput) => void
  /** Seconds played so far; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

export type UseGridPlayerInput = {
  readonly renderer: GridRenderer
  /** The grid in view. */
  readonly plan: GridPlan
  /** After mute and solo. */
  readonly audibleTrackIds: readonly TrackId[]
  readonly onNotice: (notice: Notice) => void
}

const stopped: PlayerState = { type: 'stopped' }

export const useGridPlayer = ({ renderer, plan, audibleTrackIds, onNotice }: UseGridPlayerInput): GridPlayer => {
  const player = useMemo(createSongPlayer, [])
  const [state, setState] = useState<PlayerState>(stopped)
  const [exporting, setExporting] = useState<ExportState>({ type: 'idle' })
  // The latest play asked for: a slow render must not start after a stop or another play.
  const latestPlay = useRef(0)
  // Mute and solo as they are when the render ends, not when it was asked.
  const audible = useRef(audibleTrackIds)
  audible.current = audibleTrackIds

  useEffect(() => {
    player.setAudibleTracks(audibleTrackIds)
  }, [player, audibleTrackIds])
  useEffect(() => player.stop, [player])

  const stop = () => {
    latestPlay.current++
    player.stop()
    setState(stopped)
  }

  const play = async (scope: PlayScope) => {
    stop()
    const asked = latestPlay.current
    const sections = sectionsInScope({ plan, scope })
    setState({ type: 'rendering', scope })
    const [error, grid] = await tryit(() => renderer.render(sections))()
    if (latestPlay.current !== asked) return
    if (error !== undefined) {
      setState(stopped)
      onNotice(renderFailure(error))
      return
    }
    player.play({
      grid,
      audibleTrackIds: audible.current,
      onEnded: () => {
        setState(stopped)
      },
    })
    setState({ type: 'playing', scope, timeline: timelineOf(sections) })
    if (grid.leftOut.length > 0) onNotice({ type: 'error', text: explainLeftOut(grid.leftOut) })
  }

  const exportWav = async ({ scope, fileName }: ExportWavInput) => {
    setExporting({ type: 'rendering', scope })
    const [error, mix] = await tryit(() =>
      exportMix({ renderer, plan: sectionsInScope({ plan, scope }), audibleTrackIds: audible.current }),
    )()
    setExporting({ type: 'idle' })
    if (error !== undefined) {
      onNotice(renderFailure(error))
      return
    }
    saveFile({ bytes: mix.wav, name: fileName, type: 'audio/wav' })
    onNotice(exportNotice({ fileName, leftOut: mix.leftOut }))
  }

  return {
    state,
    exporting,
    play: (scope) => {
      void play(scope)
    },
    stop,
    exportWav: (input) => {
      void exportWav(input)
    },
    positionSeconds: player.positionSeconds,
  }
}

// A technical failure (the audio worklet did not load, the browser ran out of
// memory): nothing the user did, but they must know nothing will play.
const renderFailure = (error: Error): Notice => ({ type: 'error', text: `The audio could not be rendered: ${error.message}` })

type ExportNoticeInput = { readonly fileName: string; readonly leftOut: readonly LeftOutLoop[] }

const exportNotice = ({ fileName, leftOut }: ExportNoticeInput): Notice =>
  leftOut.length === 0
    ? { type: 'info', text: `Exported ${fileName}.` }
    : { type: 'error', text: `Exported ${fileName}. ${explainLeftOut(leftOut)}` }
