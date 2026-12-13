// Track audio as plain sample arrays: laying a fitted loop along its section,
// summing tracks, joining sections. No Web Audio here, so it is tested in Node.

import type { Channels } from './clip.ts'

export type SamplesOfInput = { readonly seconds: number; readonly sampleRate: number }

export const samplesOf = ({ seconds, sampleRate }: SamplesOfInput): number => Math.round(seconds * sampleRate)

/** Left and right: a mono clip on both, anything beyond two channels dropped. */
export const stereoOf = (channels: Channels): Channels => {
  const [left, right = left] = channels
  return left === undefined || right === undefined ? [] : [left, right]
}

/** Where one pass of a loop goes, in samples. */
export type Placement = { readonly start: number; readonly length: number }

export type TileLoopInput = {
  /** One pass of the loop, already at the tempo and key of the section. */
  readonly loop: Channels
  readonly placements: readonly Placement[]
  /** The length of the section, in samples. */
  readonly length: number
  /** Each pass ends on a fade this long, so that a pass cut short does not click. */
  readonly fadeSamples: number
}

/** The loop laid at every placement; where a pass is shorter than its placement, silence. */
export const tileLoop = ({ loop, placements, length, fadeSamples }: TileLoopInput): Channels =>
  loop.map((samples) => {
    const track = new Float32Array(length)
    placements.forEach((placement) => {
      const count = Math.max(0, Math.min(placement.length, samples.length, length - placement.start))
      track.set(samples.subarray(0, count), placement.start)
      fadeOut({ samples: track, end: placement.start + count, fadeSamples: Math.min(fadeSamples, count) })
    })
    return track
  })

export type MixInput = { readonly tracks: readonly Channels[]; readonly length: number; readonly channelCount: number }

/** The tracks summed, channel by channel. */
export const mixChannels = ({ tracks, length, channelCount }: MixInput): Channels =>
  Array.from({ length: channelCount }, (_, channel) => {
    const mix = new Float32Array(length)
    tracks.forEach((track) => {
      addInto({ mix, samples: track[channel] })
    })
    return mix
  })

export type ConcatInput = { readonly parts: readonly Channels[]; readonly channelCount: number }

/** The parts one after the other. */
export const concatChannels = ({ parts, channelCount }: ConcatInput): Channels =>
  Array.from({ length: channelCount }, (_, channel) => {
    const joined = new Float32Array(parts.reduce((total, part) => total + (part[channel]?.length ?? 0), 0))
    parts.reduce((offset, part) => {
      const samples = part[channel] ?? new Float32Array(0)
      joined.set(samples, offset)
      return offset + samples.length
    }, 0)
    return joined
  })

/** The gain that brings a mix louder than full scale just down to it; 1 for any other. */
export const clippingGain = (channels: Channels): number => 1 / Math.max(1, peakOf(channels))

/** A mix louder than full scale, turned down just enough not to clip; any other is left alone. */
export const withoutClipping = (channels: Channels): Channels => {
  const gain = clippingGain(channels)
  return gain === 1 ? channels : channels.map((samples) => samples.map((sample) => sample * gain))
}

// --- one level down: plain loops over the samples ----------------------------------------

type FadeOutInput = { readonly samples: Float32Array; readonly end: number; readonly fadeSamples: number }

// A linear ramp down to zero over the last samples before `end`, in place.
const fadeOut = ({ samples, end, fadeSamples }: FadeOutInput): void => {
  for (let index = 0; index < fadeSamples; index++) {
    const at = end - fadeSamples + index
    samples[at] = (samples[at] ?? 0) * (1 - (index + 1) / fadeSamples)
  }
}

type AddIntoInput = { readonly mix: Float32Array; readonly samples: Float32Array | undefined }

const addInto = ({ mix, samples }: AddIntoInput): void => {
  if (samples === undefined) return
  const count = Math.min(mix.length, samples.length)
  for (let index = 0; index < count; index++) {
    mix[index] = (mix[index] ?? 0) + (samples[index] ?? 0)
  }
}

export const peakOf = (channels: Channels): number => {
  let peak = 0
  for (const samples of channels) {
    for (const sample of samples) {
      if (Math.abs(sample) > peak) peak = Math.abs(sample)
    }
  }
  return peak
}
