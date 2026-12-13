// What the library reads from a decoded clip, on plain sample arrays: its
// audible span and the outline of its waveform. No Web Audio here, so it is
// tested in Node; the browser decoder hands over the channels.

import { audibleRange, audibleSeconds, type AudibleRange } from '../../domain/silence.ts'

export type Channels = readonly Float32Array[]

// -60 dB: below this, an MP3's padding at the edges counts as silence.
const silenceThreshold = 0.001

export type AudibleSpanInput = { readonly channels: Channels; readonly sampleRate: number }

/** Where the sound is in a clip: from the first to the last sound on any channel. */
export type AudibleSpan = { readonly startSeconds: number; readonly seconds: number }

export const audibleSpanOf = ({ channels, sampleRate }: AudibleSpanInput): AudibleSpan => {
  const range = unionOf(channels.map((samples) => audibleRange({ samples, threshold: silenceThreshold })))
  return {
    startSeconds: range.type === 'silent' ? 0 : range.start / sampleRate,
    seconds: audibleSeconds({ range, sampleRate }),
  }
}

const unionOf = (ranges: readonly AudibleRange[]): AudibleRange =>
  ranges.reduce<AudibleRange>((union, range) => {
    if (range.type === 'silent') return union
    if (union.type === 'silent') return range
    return { type: 'audible', start: Math.min(union.start, range.start), end: Math.max(union.end, range.end) }
  }, { type: 'silent' })

/** The lowest and highest sample in one slice of the clip, across channels, from -1 to 1. */
export type Peak = { readonly min: number; readonly max: number }

export type WaveformPeaksInput = {
  readonly channels: Channels
  /** How many slices: a few dozen to a few hundred, whatever the clip length. */
  readonly count: number
}

/**
 * The clip cut into equal slices, each reduced to its lowest and highest
 * sample: enough to draw a waveform at any width. A clip shorter than the
 * count gives one peak per sample.
 */
export const waveformPeaks = ({ channels, count }: WaveformPeaksInput): readonly Peak[] => {
  const length = Math.min(...channels.map((samples) => samples.length))
  if (channels.length === 0 || length === 0 || count < 1) return []
  const slices = Math.min(count, length)
  return Array.from({ length: slices }, (_, slice) =>
    peakOf({ channels, start: Math.floor((slice * length) / slices), end: Math.floor(((slice + 1) * length) / slices) }),
  )
}

type SliceInput = { readonly channels: Channels; readonly start: number; readonly end: number }

// A plain loop: a slice of a long clip holds thousands of samples.
const peakOf = ({ channels, start, end }: SliceInput): Peak => {
  let min = 0
  let max = 0
  for (const samples of channels) {
    for (let index = start; index < end; index++) {
      const sample = samples[index] ?? 0
      if (sample < min) min = sample
      if (sample > max) max = sample
    }
  }
  return { min: Math.max(-1, min), max: Math.min(1, max) }
}
