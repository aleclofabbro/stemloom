import { describe, expect, it } from 'vitest'
import { failed, ok } from './result.ts'
import { correctBpm, declareBpm, estimateBpmFromDuration, loopBpmInSection, unknownBpm, type BpmState } from './bpm.ts'

describe('estimateBpmFromDuration', () => {
  it('reads 10.67 s in a 90 BPM section as 4 bars at about 89.97 BPM', () => {
    const estimate = estimateBpmFromDuration({ audibleSeconds: 10.67, sectionTempo: { bpm: 90 } })
    expect(estimate.type === 'estimated_from_duration' && estimate.bars).toBe(4)
    expect(estimate.type === 'estimated_from_duration' && estimate.bpm).toBeCloseTo(89.97, 2)
  })

  it('reads the same loop as 2 bars in a slow section', () => {
    const estimate = estimateBpmFromDuration({ audibleSeconds: 10.67, sectionTempo: { bpm: 45 } })
    expect(estimate).toMatchObject({ type: 'estimated_from_duration', bars: 2 })
  })

  it('measures closeness in ratio: 3 bars read becomes 4', () => {
    // 3 bars at 120 BPM last 6 s.
    expect(estimateBpmFromDuration({ audibleSeconds: 6, sectionTempo: { bpm: 120 } })).toEqual({
      type: 'estimated_from_duration',
      bars: 4,
      bpm: 160,
    })
  })

  it('stays within 1 to 16 bars, up to half an octave past them', () => {
    // 0.75 bars at 120 BPM: a short loop of 1 bar, at 160 BPM.
    expect(estimateBpmFromDuration({ audibleSeconds: 1.5, sectionTempo: { bpm: 120 } })).toMatchObject({ bars: 1 })
    expect(estimateBpmFromDuration({ audibleSeconds: 40, sectionTempo: { bpm: 120 } })).toMatchObject({ bars: 16 })
  })

  it('leaves the tempo of a one-shot or of a whole song unknown', () => {
    // 0.2 s would read as 1 bar at 1200 BPM.
    expect(estimateBpmFromDuration({ audibleSeconds: 0.2, sectionTempo: { bpm: 120 } })).toEqual(unknownBpm)
    expect(estimateBpmFromDuration({ audibleSeconds: 120, sectionTempo: { bpm: 120 } })).toEqual(unknownBpm)
  })

  it('knows nothing from an empty or broken duration', () => {
    expect(estimateBpmFromDuration({ audibleSeconds: 0, sectionTempo: { bpm: 90 } })).toEqual(unknownBpm)
    expect(estimateBpmFromDuration({ audibleSeconds: Number.NaN, sectionTempo: { bpm: 90 } })).toEqual(unknownBpm)
  })
})

describe('loopBpmInSection', () => {
  it('keeps a declared tempo and estimates an unknown one', () => {
    const declared: BpmState = { type: 'declared', bpm: 120, source: 'file_name' }
    expect(loopBpmInSection({ bpm: declared, audibleSeconds: 10.67, sectionTempo: { bpm: 90 } })).toBe(declared)
    expect(loopBpmInSection({ bpm: unknownBpm, audibleSeconds: 10.67, sectionTempo: { bpm: 90 } }).type).toBe(
      'estimated_from_duration',
    )
  })
})

describe('correctBpm', () => {
  it('doubles or halves into a manual declaration', () => {
    const estimated: BpmState = { type: 'estimated_from_duration', bpm: 90, bars: 4 }
    expect(correctBpm({ state: estimated, correction: 'double' })).toEqual(ok({ type: 'declared', bpm: 180, source: 'manual' }))
    expect(correctBpm({ state: estimated, correction: 'halve' })).toEqual(ok({ type: 'declared', bpm: 45, source: 'manual' }))
  })

  it('leaves an unknown tempo unknown', () => {
    expect(correctBpm({ state: unknownBpm, correction: 'double' })).toEqual(ok(unknownBpm))
  })

  it('refuses to go past 20 or 400 BPM', () => {
    const slow: BpmState = { type: 'declared', bpm: 30, source: 'manual' }
    expect(correctBpm({ state: slow, correction: 'halve' })).toEqual(failed({ type: 'bpm_out_of_range', min: 20, max: 400 }))
    expect(correctBpm({ state: { ...slow, bpm: 300 }, correction: 'double' }).type).toBe('failed')
  })
})

describe('declareBpm', () => {
  it('takes a tempo from 20 to 400 BPM, and nothing else', () => {
    expect(declareBpm(100)).toEqual(ok({ type: 'declared', bpm: 100, source: 'manual' }))
    expect([1000, 0.3, 0, Number.NaN].map((bpm) => declareBpm(bpm).type)).toEqual(Array(4).fill('failed'))
  })
})
