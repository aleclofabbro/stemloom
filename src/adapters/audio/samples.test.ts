import { describe, expect, it } from 'vitest'
import { clippingGain, concatChannels, mixChannels, samplesOf, stereoOf, tileLoop, withoutClipping } from './samples.ts'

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
      fadeSamples: 0,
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
      fadeSamples: 0,
    })
    expect(rounded(track)).toEqual([1, 1, 0, 0, 1, 1, 0, 0])
  })

  it('ends every pass on a short fade', () => {
    const [track] = tileLoop({ loop, placements: [{ start: 0, length: 4 }, { start: 4, length: 3 }], length: 7, fadeSamples: 2 })
    expect(rounded(track)).toEqual([1, 1, 0.5, 0, 1, 0.5, 0])
  })
})

describe('mixChannels', () => {
  it('sums the tracks channel by channel', () => {
    const mix = mixChannels({
      tracks: [
        [samples(0.25, 0.5), samples(0, 0)],
        [samples(0.25, 0), samples(0.5, 0.5)],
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

describe('withoutClipping', () => {
  it('turns down a mix louder than full scale, and leaves any other alone', () => {
    expect(withoutClipping([samples(2, -1), samples(0.5, 0)]).map(rounded)).toEqual([
      [1, -0.5],
      [0.25, 0],
    ])
    const quiet = [samples(0.5, -0.25)]
    expect(withoutClipping(quiet)).toBe(quiet)
  })

  it('gives the gain that does it', () => {
    expect(clippingGain([samples(2, -1), samples(0.5, -4)])).toBe(0.25)
    expect(clippingGain([samples(0.5, -0.25)])).toBe(1)
  })
})
