// The mix as a WAV file: what Play plays, rendered and written out.

import { mixdownOf, type GridRenderer, type LeftOutLoop } from '../adapters/audio/gridRenderer.ts'
import { withoutClipping } from '../adapters/audio/samples.ts'
import { encodeWav } from '../adapters/audio/wav.ts'
import type { TrackId } from '../domain/grid.ts'
import type { GridPlan } from '../domain/renderPlan.ts'

export type ExportMixInput = {
  readonly renderer: GridRenderer
  /** The sections to export, in order. */
  readonly plan: GridPlan
  /** Mute and solo count: muted tracks are not in the file. */
  readonly audibleTrackIds: readonly TrackId[]
}

export type ExportedMix = { readonly wav: Uint8Array; readonly leftOut: readonly LeftOutLoop[] }

export const exportMix = async ({ renderer, plan, audibleTrackIds }: ExportMixInput): Promise<ExportedMix> => {
  const grid = await renderer.render(plan)
  const mix = mixdownOf({ grid, plays: (trackId) => audibleTrackIds.includes(trackId) })
  return { wav: encodeWav({ channels: withoutClipping(mix), sampleRate: grid.sampleRate }), leftOut: grid.leftOut }
}
