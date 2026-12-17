// "Render with ElevenMusic" for the grid in view: the offer (what will be
// asked, what it should cost), the render and its steps, then the result, to
// play through the app's one transport and to download. Nothing is spent
// before the offer is accepted.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { tryit } from 'radashi'
import type { LeftOutLoop } from '../../adapters/audio/gridRenderer.ts'
import { createPreviewPlayer } from '../../adapters/audio/previewPlayer.ts'
import type { RequestError } from '../../app/generate.ts'
import { renderSong, type RenderStage } from '../../app/renderSong.ts'
import type { FragmentEntry } from '../../domain/facts.ts'
import type { SongRenderer } from '../../domain/fragment.ts'
import type { Grid, TempoAndKey } from '../../domain/grid.ts'
import type { TrackGains } from '../../domain/mix.ts'
import type { GridPlan } from '../../domain/renderPlan.ts'
import type { Result } from '../../domain/result.ts'
import {
  estimateRenderCredits,
  planSongRender,
  renderedSongMetadataOf,
  songPartsOf,
  type CreditEstimate,
  type RenderProblem,
  type SongRenderPlan,
} from '../../domain/songRender.ts'
import { songRenderingOf, type Generator } from '../generator.ts'
import { explainLeftOut } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Notice } from '../shell/notice.ts'
import { saveFile } from '../shell/saveFile.ts'
import { useTransport } from '../shell/transport.ts'
import { renderFileName } from './renderFileName.ts'

/** What accepting would do: put together when the dialog opens, from the grid as it is then. */
export type RenderOffer = {
  /** The grid to render, as the breadcrumbs name it. */
  readonly from: string
  readonly renderer: SongRenderer
  readonly sections: number
  readonly plan: Result<SongRenderPlan, RenderProblem>
  /** For ElevenMusic; the preview is free. */
  readonly credits: CreditEstimate | undefined
}

export type RenderedResult = {
  readonly fragment: FragmentEntry
  /** The grid it was rendered from. */
  readonly from: string
  readonly renderer: SongRenderer
  readonly at: string
  readonly seed: number
  readonly transitions: number
  readonly leftOut: readonly LeftOutLoop[]
}

export type SongRenderState =
  | { readonly type: 'closed' }
  | { readonly type: 'offering'; readonly offer: RenderOffer }
  | { readonly type: 'running'; readonly offer: RenderOffer; readonly stage: RenderStage }
  | { readonly type: 'ready'; readonly result: RenderedResult; readonly playing: boolean }
  /** `stage` is where it stopped: past the upload, the upload was already billed. */
  | { readonly type: 'failed'; readonly offer: RenderOffer; readonly stage: RenderStage; readonly error: RequestError }

export type SongRender = {
  readonly state: SongRenderState
  readonly open: () => void
  /** Accepts the offer: from here on credits are spent. */
  readonly accept: () => void
  /** Closes the dialog; not while a render runs. */
  readonly close: () => void
  readonly togglePlay: () => void
  /** Plays the result from this point, in seconds of its audio. */
  readonly seek: (seconds: number) => void
  /** Where the result plays, in seconds of its audio; undefined when it does not. */
  readonly positionSeconds: () => number | undefined
  readonly download: () => void
}

export type UseSongRenderInput = {
  readonly session: ProjectSession
  readonly generator: Generator
  /** The grid in view, and where it is. */
  readonly grid: Grid
  /** What the grid in view sits in: the tempo and key it inherits. */
  readonly within: TempoAndKey
  readonly from: string
  readonly gridPlan: GridPlan
  readonly trackGains: TrackGains
  readonly onNotice: (notice: Notice) => void
}

const closed: SongRenderState = { type: 'closed' }

export const useSongRender = ({ session, generator, grid, within, from, gridPlan, trackGains, onNotice }: UseSongRenderInput): SongRender => {
  const [state, setState] = useState<SongRenderState>(closed)
  const player = useMemo(createPreviewPlayer, [])
  const transport = useTransport()
  const release = useRef((): void => undefined)
  useEffect(() => player.stop, [player])

  const stopPlaying = () => {
    player.stop()
    release.current()
    setState((current) => (current.type === 'ready' ? { ...current, playing: false } : current))
  }

  const play = async ({ fragment }: RenderedResult, fromSeconds?: number) => {
    release.current = transport.begin({ scope: { type: 'clip', fragmentId: fragment.id }, stop: stopPlaying })
    setState((current) => (current.type === 'ready' ? { ...current, playing: true } : current))
    const clip = await session.clips.clipOf(fragment.audio.id)
    if (clip.type !== 'decoded') {
      stopPlaying()
      return
    }
    player.play({ buffer: clip.clip.buffer, loop: undefined, fromSeconds, onEnded: stopPlaying })
  }

  const run = async (offer: RenderOffer) => {
    if (offer.plan.type === 'failed') return
    const plan = offer.plan.value
    const { port, renderer } = songRenderingOf(generator)
    const seed = newSeed()
    let stage: RenderStage = 'preparing'
    setState({ type: 'running', offer, stage })
    const [crash, outcome] = await tryit(renderSong)({
      ports: session.ports,
      generation: port,
      renderer: session.renderer,
      gridPlan,
      trackGains,
      plan,
      name: `${offer.from} · ${renderer === 'elevenmusic' ? 'ElevenMusic render' : 'preview render'}`,
      metadata: renderedSongMetadataOf({ grid, within }),
      source: { from: offer.from, renderer, seed, transitions: plan.transitions },
      onStage: (next) => {
        stage = next
        setState({ type: 'running', offer, stage })
      },
    })
    // A technical failure (the mix could not be rendered, the store is full): nothing the user did.
    if (crash !== undefined) {
      setState(closed)
      onNotice({ type: 'error', text: `The song could not be rendered: ${crash.message}` })
      return
    }
    if (outcome.type === 'failed') {
      setState({ type: 'failed', offer, stage, error: outcome.error })
      return
    }
    const { fact, leftOut } = outcome.value
    session.record([fact])
    if (fact.type !== 'song_rendered') return
    setState({
      type: 'ready',
      playing: false,
      result: { fragment: fact.fragment, from: offer.from, renderer, at: fact.at, seed, transitions: plan.transitions, leftOut },
    })
    if (leftOut.length > 0) onNotice({ type: 'error', text: explainLeftOut(leftOut) })
  }

  const download = async ({ fragment, from: renderedFrom, renderer }: RenderedResult) => {
    const audio = await session.ports.store.readAudio(fragment.audio.id)
    if (audio === undefined) {
      onNotice({ type: 'error', text: 'The rendered audio is no longer in this browser.' })
      return
    }
    const { format } = audio
    saveFile({
      bytes: audio.bytes,
      name: renderFileName({ from: renderedFrom, renderer, format }),
      type: format === 'mp3' ? 'audio/mpeg' : 'audio/wav',
    })
  }

  return {
    state,
    open: () => {
      const { renderer } = songRenderingOf(generator)
      const plan = planSongRender(songPartsOf({ grid, within, library: session.project.library }))
      setState({
        type: 'offering',
        offer: {
          from,
          renderer,
          sections: grid.sections.length,
          plan,
          credits: renderer === 'elevenmusic' && plan.type === 'ok' ? estimateRenderCredits(plan.value.totalMs) : undefined,
        },
      })
    },
    accept: () => {
      if (state.type === 'offering' || state.type === 'failed') void run(state.offer)
    },
    close: () => {
      if (state.type === 'running') return
      if (state.type === 'ready' && state.playing) stopPlaying()
      setState(closed)
    },
    togglePlay: () => {
      if (state.type !== 'ready') return
      if (state.playing) stopPlaying()
      else void play(state.result)
    },
    seek: (seconds) => {
      if (state.type !== 'ready') return
      const jumps = state.playing && player.seek(seconds).type === 'seeking'
      if (!jumps) void play(state.result, seconds)
    },
    positionSeconds: player.positionSeconds,
    download: () => {
      if (state.type === 'ready') void download(state.result)
    },
  }
}

// The API documents no range for the seed: a positive 31-bit whole number fits any integer field.
const newSeed = (): number => Math.floor(Math.random() * 2 ** 31)
