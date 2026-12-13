// Track audio as plain sample arrays: laying a fitted loop along its section,
// easing the seams where passes meet, summing tracks, joining sections, and
// the level of a mix. No Web Audio here, so it is tested in Node.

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
  /** How many samples on each side of a seam are eased (see `easeSeam`). */
  readonly seamSamples: number
}

/**
 * The loop laid at every placement; where a pass is shorter than its
 * placement, silence. Inside the section every seam is eased: one pass into
 * the next, a pass into silence, silence into a pass. The two edges of the
 * section are left as they are, for the section before and after to meet.
 */
export const tileLoop = ({ loop, placements, length, seamSamples }: TileLoopInput): Channels =>
  loop.map((samples) => {
    const track = new Float32Array(length)
    const spans = placements.map((placement) => layPass({ track, pass: samples, placement })).filter(isSounding)
    seamsWithin({ spans, length }).forEach((seam) => {
      easeSeam({
        before: seam.before === 'sound' ? track.subarray(0, seam.at) : undefined,
        after: seam.after === 'sound' ? track.subarray(seam.at) : undefined,
        width: seamSamples,
      })
    })
    return track
  })

export type EaseSeamInput = {
  /** The audio that ends at the seam; undefined for silence. Changed in place. */
  readonly before: Float32Array | undefined
  /** The audio that starts at the seam; undefined for silence. Changed in place. */
  readonly after: Float32Array | undefined
  /** How many samples on each side take part. */
  readonly width: number
}

/**
 * Takes the step out of a seam without fading the sound: where the waveform
 * jumps (a loop cut anywhere, a pass that starts far from zero, sound out of
 * or into silence), a smooth offset that is as large as the jump at the seam
 * and gone `width` samples away is added on each side. The level and the
 * attack stay as they are; a seam that already joins smoothly is left
 * practically alone. Against silence, the sounding side takes all of it, so
 * it starts or ends at zero.
 */
export const easeSeam = ({ before, after, width }: EaseSeamInput): void => {
  const step = stepAcross({ before, after })
  if (step === 0 || width < 1) return
  const shareBefore = before === undefined ? 0 : after === undefined ? 1 : 0.5
  if (before !== undefined) addOffset({ samples: before, offset: step * shareBefore, width, from: 'end' })
  if (after !== undefined) addOffset({ samples: after, offset: -step * (1 - shareBefore), width, from: 'start' })
}

/** A track's audio, and how loud it goes into the mix. */
export type CircularExcerptInput = { readonly samples: Float32Array; readonly start: number; readonly length: number }

/** `length` samples of a loop from `start`, going round it as often as needed; `start` may be negative. */
export const circularExcerpt = ({ samples, start, length }: CircularExcerptInput): Float32Array => {
  const size = samples.length
  return size === 0
    ? new Float32Array(length)
    : Float32Array.from({ length }, (_, index) => samples[(((start + index) % size) + size) % size] ?? 0)
}

export type MixedTrack = { readonly channels: Channels; readonly gain: number }

export type MixInput = { readonly tracks: readonly MixedTrack[]; readonly length: number; readonly channelCount: number }

/** The tracks summed, channel by channel, each at its gain. */
export const mixChannels = ({ tracks, length, channelCount }: MixInput): Channels =>
  Array.from({ length: channelCount }, (_, channel) => {
    const mix = new Float32Array(length)
    tracks.forEach(({ channels, gain }) => {
      addInto({ mix, samples: channels[channel], gain })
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

// --- the level of a mix --------------------------------------------------------------------------

export const gainOfDecibels = (decibels: number): number => 10 ** (decibels / 20)

/** Every mix is turned down this much: its level does not hang on its loudest sample. */
export const headroomDecibels = -6

/** No mix goes above this, between the samples too: a converted MP3 does not clip. */
export const ceilingDecibels = -1

/**
 * The gain of the master: the fixed headroom, lower only for a mix so dense
 * that the headroom would not keep it under the ceiling.
 */
export const mixGain = (channels: Channels): number =>
  Math.min(gainOfDecibels(headroomDecibels), gainOfDecibels(ceilingDecibels) / truePeakOf(channels))

export type ScaledInput = { readonly channels: Channels; readonly gain: number }

export const scaled = ({ channels, gain }: ScaledInput): Channels =>
  gain === 1 ? channels : channels.map((samples) => samples.map((sample) => sample * gain))

/** A mix above the ceiling, turned down just enough to sit on it; any other is left alone. */
export const underCeiling = (channels: Channels): Channels =>
  scaled({ channels, gain: Math.min(1, gainOfDecibels(ceilingDecibels) / truePeakOf(channels)) })

/**
 * The highest level of the waveform the samples stand for, between the
 * samples too: four times oversampled, around the loud samples only.
 */
export const truePeakOf = (channels: Channels): number => {
  const samplePeak = peakOf(channels)
  return channels.reduce(
    (peak, samples) => Math.max(peak, peakBetweenSamples({ samples, from: samplePeak * loudShare })),
    samplePeak,
  )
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

// --- one level down: plain loops over the samples ----------------------------------------

type Span = { readonly start: number; readonly end: number }

type LayPassInput = { readonly track: Float32Array; readonly pass: Float32Array; readonly placement: Placement }

// Copies one pass in place; gives back where it sounds.
const layPass = ({ track, pass, placement }: LayPassInput): Span => {
  const count = Math.max(0, Math.min(placement.length, pass.length, track.length - placement.start))
  track.set(pass.subarray(0, count), placement.start)
  return { start: placement.start, end: placement.start + count }
}

const isSounding = ({ start, end }: Span): boolean => end > start

type SeamSide = 'sound' | 'silence'

type Seam = { readonly at: number; readonly before: SeamSide; readonly after: SeamSide }

type SeamsWithinInput = { readonly spans: readonly Span[]; readonly length: number }

// The start of every pass but at the section's own start, and the end of a
// pass that silence follows; a pass that ends where the next starts is one seam.
const seamsWithin = ({ spans, length }: SeamsWithinInput): readonly Seam[] =>
  spans.flatMap((span, index): readonly Seam[] => {
    const joined = spans[index - 1]?.end === span.start
    const intoSilence = span.end < length && spans[index + 1]?.start !== span.end
    return [
      ...(span.start > 0 ? [{ at: span.start, before: joined ? 'sound' : 'silence', after: 'sound' } as const] : []),
      ...(intoSilence ? [{ at: span.end, before: 'sound', after: 'silence' } as const] : []),
    ]
  })

type StepAcrossInput = { readonly before: Float32Array | undefined; readonly after: Float32Array | undefined }

// How far the first sample after the seam is from where the waveform before
// it was heading: its last value, plus the slope of the two sides.
const stepAcross = ({ before, after }: StepAcrossInput): number => {
  const last = before?.at(-1) ?? 0
  const first = after?.[0] ?? 0
  if (before === undefined || after === undefined) return first - last
  const slopeBefore = last - (before.at(-2) ?? last)
  const slopeAfter = (after[1] ?? first) - first
  return first - (last + (slopeBefore + slopeAfter) / 2)
}

type AddOffsetInput = {
  readonly samples: Float32Array
  readonly offset: number
  readonly width: number
  /** The edge where the offset is whole; it fades towards the other side. */
  readonly from: 'start' | 'end'
}

// A raised cosine: the whole offset at the edge, none `width` samples in, flat at both ends.
const addOffset = ({ samples, offset, width, from }: AddOffsetInput): void => {
  const span = Math.min(width, samples.length)
  for (let distance = 0; distance < span; distance++) {
    const at = from === 'start' ? distance : samples.length - 1 - distance
    samples[at] = (samples[at] ?? 0) + (offset * (1 + Math.cos((Math.PI * distance) / width))) / 2
  }
}

type AddIntoInput = { readonly mix: Float32Array; readonly samples: Float32Array | undefined; readonly gain: number }

const addInto = ({ mix, samples, gain }: AddIntoInput): void => {
  if (samples === undefined || gain === 0) return
  const count = Math.min(mix.length, samples.length)
  for (let index = 0; index < count; index++) {
    mix[index] = (mix[index] ?? 0) + (samples[index] ?? 0) * gain
  }
}

// Peaks between samples come next to loud samples: quieter stretches are not interpolated.
const loudShare = 0.5

const oversampling = 4

// Samples on each side of the point interpolated.
const sincTaps = 16

// For each point between two samples, the weights of the samples around it: a
// windowed sinc, the ideal reconstruction cut to a few samples.
const interpolationWeights: readonly Float64Array[] = Array.from({ length: oversampling - 1 }, (_, phase) => {
  const fraction = (phase + 1) / oversampling
  return Float64Array.from({ length: 2 * sincTaps }, (_, tap) => {
    const distance = fraction + sincTaps - 1 - tap
    const window = 0.5 + 0.5 * Math.cos((Math.PI * distance) / (sincTaps + 1))
    return (Math.sin(Math.PI * distance) / (Math.PI * distance)) * window
  })
})

type PeakBetweenInput = { readonly samples: Float32Array; readonly from: number }

const peakBetweenSamples = ({ samples, from }: PeakBetweenInput): number => {
  let peak = 0
  for (let index = 0; index + 1 < samples.length; index++) {
    if (Math.abs(samples[index] ?? 0) < from && Math.abs(samples[index + 1] ?? 0) < from) continue
    for (const weights of interpolationWeights) {
      let value = 0
      for (let tap = 0; tap < weights.length; tap++) {
        value += (samples[index - sincTaps + 1 + tap] ?? 0) * (weights[tap] ?? 0)
      }
      if (Math.abs(value) > peak) peak = Math.abs(value)
    }
  }
  return peak
}
