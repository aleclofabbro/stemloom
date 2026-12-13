// The mix as a WAV file: what Play plays, rendered and written out at the
// level it is heard at.

import { fullMixOf, mixdownOf, type GridRenderer, type LeftOutLoop } from '../adapters/audio/gridRenderer.ts'
import { mixGain, scaled, underCeiling } from '../adapters/audio/samples.ts'
import { encodeWav } from '../adapters/audio/wav.ts'
import type { TrackGains } from '../domain/mix.ts'
import type { GridPlan } from '../domain/renderPlan.ts'

export type ExportMixInput = {
  readonly renderer: GridRenderer
  /** The sections to export, in order. */
  readonly plan: GridPlan
  /** Volume, mute and solo, as heard: a track at 0 is not in the file. */
  readonly trackGains: TrackGains
}

export type ExportedMix = { readonly wav: Uint8Array; readonly leftOut: readonly LeftOutLoop[] }

/**
 * The master gain is the player's, measured on every track whatever is
 * muted: a track played alone is exported as loud as it is heard.
 */
export const exportMix = async ({ renderer, plan, trackGains }: ExportMixInput): Promise<ExportedMix> => {
  const grid = await renderer.render(plan)
  const heard = mixdownOf({ grid, gainOf: (trackId) => trackGains[trackId] ?? 0 })
  const mix = underCeiling(scaled({ channels: heard, gain: mixGain(fullMixOf(grid)) }))
  return { wav: encodeWav({ channels: mix, sampleRate: grid.sampleRate }), leftOut: grid.leftOut }
}
