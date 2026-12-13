import { describe, expect, it } from 'vitest'
import { audibleSpanOf, waveformPeaks } from './clip.ts'

const samples = (...values: number[]) => Float32Array.from(values)

describe('audibleSpanOf', () => {
  it('trims the silence at the edges, across channels', () => {
    const left = samples(0, 0, 0.5, 0.5, 0, 0, 0, 0)
    const right = samples(0, 0, 0, 0, 0, -0.5, 0, 0)
    expect(audibleSpanOf({ channels: [left, right], sampleRate: 4 })).toEqual({ startSeconds: 0.5, seconds: 1 })
  })

  it('reads a silent clip as zero seconds', () => {
    expect(audibleSpanOf({ channels: [samples(0, 0.0005, 0)], sampleRate: 4 })).toEqual({ startSeconds: 0, seconds: 0 })
  })
})

describe('waveformPeaks', () => {
  it('reduces each slice to its lowest and highest sample, across channels', () => {
    const left = samples(0.1, -0.2, 0.5, 0.3)
    const right = samples(0, 0.4, -0.9, 0)
    const peaks = waveformPeaks({ channels: [left, right], count: 2 })
    expect(peaks.map(({ min, max }) => [min, max].map((value) => Math.round(value * 10) / 10))).toEqual([
      [-0.2, 0.4],
      [-0.9, 0.5],
    ])
  })

  it('gives the asked number of slices for a long clip, one per sample for a short one', () => {
    const long = new Float32Array(44_100).map((_, index) => Math.sin(index / 10))
    expect(waveformPeaks({ channels: [long], count: 64 })).toHaveLength(64)
    expect(waveformPeaks({ channels: [samples(0.5, -0.5)], count: 64 })).toEqual([
      { min: 0, max: 0.5 },
      { min: -0.5, max: 0 },
    ])
  })

  it('gives nothing for an empty clip', () => {
    expect(waveformPeaks({ channels: [], count: 8 })).toEqual([])
    expect(waveformPeaks({ channels: [new Float32Array(0)], count: 8 })).toEqual([])
  })
})
