// Mute and solo: which tracks of a grid are heard. A way of listening, not a
// change to the song, so it is not a fact. With each track's volume, which is
// part of the song, they give how loud every track is heard.

import { fullVolume, type Track, type TrackId } from './grid.ts'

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

/** How loud each track is heard, as a gain: 1 at full volume, 0 when it is not heard. */
export type TrackGains = Readonly<Record<TrackId, number>>

export type TrackGainsInput = { readonly tracks: readonly Track[]; readonly mix: TrackMix }

export const trackGainsOf = ({ tracks, mix }: TrackGainsInput): TrackGains => {
  const audible = audibleTrackIds({ trackIds: tracks.map(({ id }) => id), mix })
  return Object.fromEntries(tracks.map((track) => [track.id, audible.includes(track.id) ? volumeGainOf(track) : 0]))
}

/** The gain of a track's volume alone: what it plays at inside a nested section, where nothing is muted. */
export const volumeGainOf = ({ volume }: Pick<Track, 'volume'>): number => 10 ** ((volume ?? fullVolume) / 20)

/** The gain of every track at its volume. */
export const volumeGainsOf = (tracks: readonly Track[]): TrackGains =>
  Object.fromEntries(tracks.map((track) => [track.id, volumeGainOf(track)]))

const toggled = ({ ids, id }: { readonly ids: readonly TrackId[]; readonly id: TrackId }): readonly TrackId[] =>
  ids.includes(id) ? ids.filter((each) => each !== id) : [...ids, id]
