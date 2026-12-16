// "Render with ElevenMusic": the grid in view, played again from end to end by
// a song renderer. The mix is exported as it is heard, handed to the
// generator, composed again from the plan, and kept in the library with where
// it comes from. Two paid calls at most; a failure of the first spends
// nothing on the second.

import type { GridRenderer, LeftOutLoop } from '../adapters/audio/gridRenderer.ts'
import type { Fact } from '../domain/facts.ts'
import type { FragmentMetadata, SongRenderSource } from '../domain/fragment.ts'
import type { GenerationPort } from '../domain/generation.ts'
import type { TrackGains } from '../domain/mix.ts'
import type { GridPlan } from '../domain/renderPlan.ts'
import { failed, ok, type Result } from '../domain/result.ts'
import type { SongRenderPlan } from '../domain/songRender.ts'
import { exportMix } from './exportMix.ts'
import type { RequestError } from './generate.ts'
import { storeNewAudio } from './newAudio.ts'
import type { AppPorts } from './ports.ts'

/** What is going on, in order: the mix is rendered here, handed over, then played again there. */
export type RenderStage = 'preparing' | 'uploading' | 'composing'

export type RenderSongInput = {
  readonly ports: AppPorts
  readonly generation: GenerationPort
  readonly renderer: GridRenderer
  /** The sections to render, in order: the same Export WAV writes. */
  readonly gridPlan: GridPlan
  /** Volume, mute and solo, as heard. */
  readonly trackGains: TrackGains
  /** What to keep of the mix and where to ask for a transition. */
  readonly plan: SongRenderPlan
  /** The name the result takes in the library. */
  readonly name: string
  /** What the grid says of the song: its tempo and key, when every section shares them. */
  readonly metadata: FragmentMetadata
  readonly source: SongRenderSource
  readonly onStage: (stage: RenderStage) => void
}

export type RenderedSong = { readonly fact: Fact; readonly leftOut: readonly LeftOutLoop[] }

export const renderSong = async ({
  ports,
  generation,
  renderer,
  gridPlan,
  trackGains,
  plan,
  name,
  metadata,
  source,
  onStage,
}: RenderSongInput): Promise<Result<RenderedSong, RequestError>> => {
  onStage('preparing')
  const mix = await exportMix({ renderer, plan: gridPlan, trackGains })
  onStage('uploading')
  const uploaded = await generation.uploadSong({ audio: { format: 'wav', bytes: mix.wav } })
  if (uploaded.type === 'failed') return uploaded
  onStage('composing')
  const rendered = await generation.renderSong({ songId: uploaded.value.songId, plan, seed: source.seed })
  if (rendered.type === 'failed') return rendered
  const entry = await storeNewAudio({ ports, audio: rendered.value, name, metadata })
  if (entry.type === 'failed')
    return failed({
      type: 'unusable_audio',
      reason: entry.error.type,
      message: entry.error.type === 'silent' ? 'The rendered song is silent.' : entry.error.message,
    })
  const fact: Fact = { type: 'song_rendered', at: ports.now(), fragment: entry.value, source }
  await ports.store.appendFact(fact)
  return ok({ fact, leftOut: mix.leftOut })
}
