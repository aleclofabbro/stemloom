import { describe, expect, it } from 'vitest'
import {
  circularExcerpt,
  concatChannels,
  easeSeam,
  gainOfDecibels,
  mixChannels,
  mixGain,
  samplesOf,
  stereoOf,
  tileLoop,
  truePeakOf,
  underCeiling,
} from './samples.ts'

const samples = (...values: number[]) => Float32Array.from(values)

const rounded = (values: Float32Array | undefined): readonly number[] =>
  Array.from(values ?? [], (value) => Math.round(value * 100) / 100)

describe('samplesOf', () => {
  it('rounds seconds to whole samples', () => {
    expect(samplesOf({ seconds: 8, sampleRate: 44_100 })).toBe(352_800)
    expect(samplesOf({ seconds: 0.00001, sampleRate: 44_100 })).toBe(0)
  })
})

describe('stereoOf', () => {
  it('puts a mono clip on both channels and keeps the first two of more', () => {
    const [mono, left, right, extra] = [samples(1), samples(2), samples(3), samples(4)]
    expect(stereoOf([mono])).toEqual([mono, mono])
    expect(stereoOf([left, right, extra])).toEqual([left, right])
    expect(stereoOf([])).toEqual([])
  })
})

describe('tileLoop', () => {
  const loop = [samples(1, 1, 1, 1)]

  it('lays the loop at every placement and cuts the last pass with the section', () => {
    const [track] = tileLoop({
      loop,
      placements: [
        { start: 0, length: 4 },
        { start: 4, length: 4 },
        { start: 8, length: 2 },
      ],
      length: 10,
      seamSamples: 0,
    })
    expect(rounded(track)).toEqual([1, 1, 1, 1, 1, 1, 1, 1, 1, 1])
  })

  it('leaves silence where a pass is shorter than its placement', () => {
    const [track] = tileLoop({
      loop: [samples(1, 1)],
      placements: [
        { start: 0, length: 4 },
        { start: 4, length: 4 },
      ],
      length: 8,
      seamSamples: 0,
    })
    expect(rounded(track)).toEqual([1, 1, 0, 0, 1, 1, 0, 0])
  })

  it('eases a step between passes without fading the sound around it', () => {
    // A ramp whose end does not meet its start: a step of 0.3 at every seam.
    const ramp = [samples(0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7)]
    const [track] = tileLoop({ loop: ramp, placements: [{ start: 0, length: 7 }, { start: 7, length: 7 }], length: 14, seamSamples: 3 })
    const values = Array.from(track ?? [])
    // The step is gone: each sample moves on from the one before by the slope, 0.1.
    const steps = values.slice(1).map((value, index) => value - (values[index] ?? 0))
    expect(Math.max(...steps.map(Math.abs))).toBeLessThan(0.21)
    // Away from the seam, the loop as it was.
    expect(rounded(track).slice(0, 3)).toEqual([0.1, 0.2, 0.3])
    expect(rounded(track).slice(11)).toEqual([0.5, 0.6, 0.7])
  })

  it('lets a pass into silence end at zero, and come out of it from zero', () => {
    const [track] = tileLoop({
      loop: [samples(1, 1, 1, 1)],
      placements: [{ start: 0, length: 6 }, { start: 6, length: 6 }],
      length: 12,
      seamSamples: 2,
    })
    expect(rounded(track)).toEqual([1, 1, 0.5, 0, 0, 0, 0, 0.5, 0.5, 0, 0, 0])
  })

  it("leaves the section's own edges to the sections around it", () => {
    const [track] = tileLoop({ loop: [samples(1, 1)], placements: [{ start: 0, length: 2 }], length: 2, seamSamples: 2 })
    expect(rounded(track)).toEqual([1, 1])
  })
})

describe('easeSeam', () => {
  it('leaves a seam that already joins smoothly practically alone', () => {
    const before = samples(0, 0.1, 0.2, 0.3)
    const after = samples(0.4, 0.5, 0.6)
    easeSeam({ before, after, width: 3 })
    expect([...rounded(before), ...rounded(after)]).toEqual([0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6])
  })

  it('shares a step between the two sides, the whole of it at the seam', () => {
    const before = samples(0, 0, 0, 0)
    const after = samples(1, 1, 1, 1)
    easeSeam({ before, after, width: 2 })
    expect([...rounded(before), ...rounded(after)]).toEqual([0, 0, 0.25, 0.5, 0.5, 0.75, 1, 1])
  })
})

describe('circularExcerpt', () => {
  it('goes round the loop, backwards from its start too', () => {
    expect(rounded(circularExcerpt({ samples: samples(1, 2, 3), start: -2, length: 7 }))).toEqual([2, 3, 1, 2, 3, 1, 2])
  })
})

describe('mixChannels', () => {
  it('sums the tracks channel by channel', () => {
    const mix = mixChannels({
      tracks: [
        { channels: [samples(0.25, 0.5), samples(0, 0)], gain: 1 },
        { channels: [samples(0.5, 0), samples(1, 1)], gain: 0.5 },
      ],
      length: 2,
      channelCount: 2,
    })
    expect(mix.map(rounded)).toEqual([
      [0.5, 0.5],
      [0.5, 0.5],
    ])
  })

  it('gives silence of the right length without tracks', () => {
    expect(mixChannels({ tracks: [], length: 3, channelCount: 2 }).map(rounded)).toEqual([
      [0, 0, 0],
      [0, 0, 0],
    ])
  })
})

describe('concatChannels', () => {
  it('joins the parts one after the other', () => {
    const joined = concatChannels({ parts: [[samples(1, 2)], [samples(3)]], channelCount: 1 })
    expect(joined.map(rounded)).toEqual([[1, 2, 3]])
  })
})

describe('the level of a mix', () => {
  it('turns every mix down by the same headroom, whatever its peak', () => {
    expect(mixGain([samples(0.25, -0.1)])).toBeCloseTo(gainOfDecibels(-6), 6)
    expect(mixGain([samples(0.9, -0.1)])).toBeCloseTo(gainOfDecibels(-6), 6)
  })

  it('turns a mix too dense for the headroom down to the ceiling', () => {
    expect(mixGain([samples(0, 4, 0)])).toBeLessThan(gainOfDecibels(-1) / 4 + 1e-6)
  })

  it('finds the peak between the samples', () => {
    // A sine at a quarter of the rate, sampled 45 degrees off its peaks: every sample at 0.71, the wave at 1.
    const sine = Float32Array.from({ length: 256 }, (_, index) => Math.sin((Math.PI / 2) * index + Math.PI / 4))
    expect(truePeakOf([sine])).toBeGreaterThan(0.99)
    expect(truePeakOf([sine])).toBeLessThan(1.02)
  })

  it('brings a mix above the ceiling down to it, and leaves any other alone', () => {
    const loud = underCeiling([samples(0, 2, 0)])
    expect(truePeakOf(loud)).toBeCloseTo(gainOfDecibels(-1), 2)
    const quiet = [samples(0.5, -0.25)]
    expect(underCeiling(quiet)).toBe(quiet)
  })
})
