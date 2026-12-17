// Playing and exporting the grid in view: the plan is rendered first (fitted
// loops are kept, so a second play starts at once), then scheduled on the
// audio clock or written to a WAV file. An edit made while it plays is heard
// from where the song is: the new plan is rendered, then takes over. A
// section can loop; the song plays once.
//
// A cursor marks where play starts: shift+click puts it somewhere in the
// grid. While the grid plays, the sound jumps there; stopped, it waits there
// for the next play. A section playing on its own, pressed in another
// section, gives way to that section played the same way, from the place.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { tryit } from 'radashi'
import type { GridRenderer, LeftOutLoop, RenderedGrid } from '../../adapters/audio/gridRenderer.ts'
import { createSongPlayer } from '../../adapters/audio/songPlayer.ts'
import { exportMix } from '../../app/exportMix.ts'
import type { SectionId } from '../../domain/grid.ts'
import type { TrackGains } from '../../domain/mix.ts'
import { secondsOfPlace, type CursorPlace } from '../../domain/cursor.ts'
import { positionAfterChange } from '../../domain/playPosition.ts'
import {
  sectionsInScope,
  soundOf,
  timelineOf,
  type GridPlan,
  type PlayScope,
  type TimelineEntry,
} from '../../domain/renderPlan.ts'
import { explainLeftOut } from '../messages.ts'
import type { Notice } from '../shell/notice.ts'
import { saveFile } from '../shell/saveFile.ts'
import { useStarter, useTransport } from '../shell/transport.ts'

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
  /** Where play starts, when put somewhere; undefined for the start of what plays. */
  readonly cursor: CursorPlace | undefined
  /** Moves the cursor there, and the sound with it while the grid plays. */
  readonly seek: (place: CursorPlace) => void
  /** The cursor back to the start; while the grid plays, the sound too. */
  readonly rewind: () => void
  readonly exportWav: (input: ExportWavInput) => void
  /** Seconds played so far; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

export type UseGridPlayerInput = {
  readonly renderer: GridRenderer
  /** The grid in view. */
  readonly plan: GridPlan
  /** Volume, mute and solo of each track. */
  readonly trackGains: TrackGains
  /** Whether a section played on its own goes round until stopped. */
  readonly loopedSections: ReadonlySet<SectionId>
  readonly onNotice: (notice: Notice) => void
}

/** What plays now, and what was last asked to play: they differ while an edit is being rendered. */
type Playing = {
  readonly scope: PlayScope
  /** The sections the audio playing was rendered from. */
  readonly sections: GridPlan
  readonly loop: boolean
  /** The sound of the latest plan asked for, and whether it loops. */
  readonly asked: string
}

const stopped: PlayerState = { type: 'stopped' }

export const useGridPlayer = ({ renderer, plan, trackGains, loopedSections, onNotice }: UseGridPlayerInput): GridPlayer => {
  const player = useMemo(createSongPlayer, [])
  const transport = useTransport()
  // Hands the transport back when this player stops.
  const release = useRef((): void => undefined)
  const [state, setState] = useState<PlayerState>(stopped)
  const [exporting, setExporting] = useState<ExportState>({ type: 'idle' })
  // The latest play asked for: a slow render must not start after a stop or another play.
  const latestPlay = useRef(0)
  // The latest edit followed: an older render that ends late is dropped.
  const latestFollow = useRef(0)
  const playing = useRef<Playing | undefined>(undefined)
  // Read when a slow render ends: a place pressed meanwhile is where it starts.
  const cursorAt = useRef<CursorPlace | undefined>(undefined)
  const [cursor, setCursor] = useState<CursorPlace | undefined>(undefined)
  const moveCursor = (place: CursorPlace | undefined) => {
    cursorAt.current = place
    setCursor(place)
  }
  // Volume, mute and solo as they are when a render ends, not when it was asked.
  const gains = useRef(trackGains)
  gains.current = trackGains

  useEffect(() => {
    player.setTrackGains(trackGains)
  }, [player, trackGains])
  useEffect(() => player.stop, [player])

  const stop = () => {
    latestPlay.current++
    playing.current = undefined
    player.stop()
    setState(stopped)
    release.current()
  }

  const play = async (scope: PlayScope) => {
    stop()
    release.current = transport.begin({ scope, stop })
    const asked = latestPlay.current
    const sections = sectionsInScope({ plan, scope })
    const loop = loops(scope)
    setState({ type: 'rendering', scope })
    const [error, grid] = await tryit(() => renderOf({ sections, loop }))()
    if (latestPlay.current !== asked) return
    if (error !== undefined) {
      setState(stopped)
      onNotice(renderFailure(error))
      return
    }
    player.play({ grid, trackGains: gains.current, loop, fromSeconds: startOf({ sections, cursor: cursorAt.current }), onEnded: stop })
    playing.current = { scope, sections, loop, asked: askedOf({ sections, loop }) }
    setState({ type: 'playing', scope, timeline: timelineOf(sections) })
    noticeLeftOut(grid)
  }

  const follow = async ({ sections: next, loop }: Pick<Playing, 'sections' | 'loop'>) => {
    const asked = latestPlay.current
    const followed = ++latestFollow.current
    const [error, grid] = await tryit(() => renderOf({ sections: next, loop }))()
    const now = playing.current
    if (latestPlay.current !== asked || latestFollow.current !== followed || now === undefined) return
    if (error !== undefined) {
      onNotice(renderFailure(error))
      return
    }
    const outcome = player.follow({
      grid,
      trackGains: gains.current,
      loop,
      positionAfter: (seconds) => {
        const position = positionAfterChange({ before: now.sections, after: next, seconds })
        // A loop whose bar is gone goes round to its start.
        return loop && position.type === 'ended' && next.length > 0 ? { type: 'at', seconds: 0 } : position
      },
    })
    if (outcome.type !== 'following') {
      stop()
      return
    }
    playing.current = { ...now, sections: next, loop }
    setState({ type: 'playing', scope: now.scope, timeline: timelineOf(next) })
    noticeLeftOut(grid)
  }

  const seek = (place: CursorPlace) => {
    moveCursor(place)
    const now = playing.current
    // Stopped, or still rendering: the play to come starts there.
    if (now === undefined) return
    const at = secondsOfPlace({ timeline: timelineOf(now.sections), place })
    if (at.type === 'at') player.seek(at.seconds)
    else if (now.scope.type === 'section') void play({ type: 'section', sectionId: place.sectionId })
  }

  const rewind = () => {
    moveCursor(undefined)
    if (playing.current !== undefined) player.seek(0)
  }

  // An edit while the song plays: rendered, then heard from where the song is.
  useEffect(() => {
    const now = playing.current
    if (state.type !== 'playing' || now === undefined) return
    const next = sectionsInScope({ plan, scope: now.scope })
    const loop = loops(now.scope)
    const asked = askedOf({ sections: next, loop })
    if (asked === now.asked) return
    playing.current = { ...now, asked }
    void follow({ sections: next, loop })
  }, [plan, state, loopedSections])

  const loops = (scope: PlayScope): boolean => scope.type === 'section' && loopedSections.has(scope.sectionId)

  const renderOf = ({ sections, loop }: Pick<Playing, 'sections' | 'loop'>) =>
    loop ? renderer.renderLoop(sections) : renderer.render(sections)

  // The space bar plays the grid again: the same section if it is still there, else the whole grid.
  useStarter({
    kind: 'grid',
    start: (scope) => {
      const stillThere = scope.type === 'section' && plan.some(({ sectionId }) => sectionId === scope.sectionId)
      void play(stillThere ? scope : { type: 'song' })
    },
  })

  const noticeLeftOut = (grid: RenderedGrid) => {
    if (grid.leftOut.length > 0) onNotice({ type: 'error', text: explainLeftOut(grid.leftOut) })
  }

  const exportWav = async ({ scope, fileName }: ExportWavInput) => {
    setExporting({ type: 'rendering', scope })
    const [error, mix] = await tryit(() =>
      exportMix({ renderer, plan: sectionsInScope({ plan, scope }), trackGains: gains.current }),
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
    cursor,
    seek,
    rewind,
    exportWav: (input) => {
      void exportWav(input)
    },
    positionSeconds: player.positionSeconds,
  }
}

type StartOfInput = { readonly sections: GridPlan; readonly cursor: CursorPlace | undefined }

// Where the cursor is in what is about to play; its start, without a cursor or when its section is not part of it.
const startOf = ({ sections, cursor }: StartOfInput): number => {
  const at = cursor === undefined ? undefined : secondsOfPlace({ timeline: timelineOf(sections), place: cursor })
  return at?.type === 'at' ? at.seconds : 0
}

const askedOf = ({ sections, loop }: Pick<Playing, 'sections' | 'loop'>): string =>
  `${loop ? 'loop' : 'once'} ${soundOf(sections)}`

// A technical failure (the audio worklet did not load, the browser ran out of
// memory): nothing the user did, but they must know nothing will play.
const renderFailure = (error: Error): Notice => ({ type: 'error', text: `The audio could not be rendered: ${error.message}` })

type ExportNoticeInput = { readonly fileName: string; readonly leftOut: readonly LeftOutLoop[] }

const exportNotice = ({ fileName, leftOut }: ExportNoticeInput): Notice =>
  leftOut.length === 0
    ? { type: 'info', text: `Exported ${fileName}.` }
    : { type: 'error', text: `Exported ${fileName}. ${explainLeftOut(leftOut)}` }
