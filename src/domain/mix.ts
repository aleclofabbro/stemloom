// Mute and solo: which tracks of a grid are heard. A way of listening, not a
// change to the song, so it is not a fact.

import type { TrackId } from './grid.ts'

export type TrackMix = { readonly muted: readonly TrackId[]; readonly soloed: readonly TrackId[] }

export const openMix: TrackMix = { muted: [], soloed: [] }

export type ToggleInput = { readonly mix: TrackMix; readonly trackId: TrackId }

export const toggleMute = ({ mix, trackId }: ToggleInput): TrackMix => ({
  ...mix,
  muted: toggled({ ids: mix.muted, id: trackId }),
})

export const toggleSolo = ({ mix, trackId }: ToggleInput): TrackMix => ({
  ...mix,
  soloed: toggled({ ids: mix.soloed, id: trackId }),
})

export type AudibleTracksInput = { readonly trackIds: readonly TrackId[]; readonly mix: TrackMix }

/**
 * A solo among these tracks silences the ones that are not soloed; a muted
 * track is silent either way. Solos on the tracks of other grids do not count.
 */
export const audibleTrackIds = ({ trackIds, mix }: AudibleTracksInput): readonly TrackId[] => {
  const anySolo = trackIds.some((id) => mix.soloed.includes(id))
  return trackIds.filter((id) => !mix.muted.includes(id) && (!anySolo || mix.soloed.includes(id)))
}

const toggled = ({ ids, id }: { readonly ids: readonly TrackId[]; readonly id: TrackId }): readonly TrackId[] =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]
