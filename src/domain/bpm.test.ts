import { describe, expect, it } from 'vitest'
import { failed, ok } from './result.ts'
import { correctBpm, declareBpm, estimateBpmFromDuration, loopTempoInSection } from './bpm.ts'
import { declared, unknown, type Known } from './known.ts'

describe('estimateBpmFromDuration', () => {
  it('reads 10.67 s in a 90 BPM section as 4 bars at about 89.97 BPM', () => {
    const estimate = estimateBpmFromDuration({ audibleSeconds: 10.67, sectionTempo: { bpm: 90 } })
    expect(estimate?.bars).toBe(4)
    expect(estimate?.bpm).toBeCloseTo(89.97, 2)
  })

  it('reads the same loop as 2 bars in a slow section', () => {
    const estimate = estimateBpmFromDuration({ audibleSeconds: 10.67, sectionTempo: { bpm: 45 } })
    expect(estimate).toMatchObject({ bars: 2 })
  })

  it('measures closeness in ratio: 3 bars read becomes 4', () => {
    // 3 bars at 120 BPM last 6 s.
    expect(estimateBpmFromDuration({ audibleSeconds: 6, sectionTempo: { bpm: 120 } })).toEqual({ bars: 4, bpm: 160 })
  })

  it('stays within 1 to 16 bars, up to half an octave past them', () => {
    // 0.75 bars at 120 BPM: a short loop of 1 bar, at 160 BPM.
    expect(estimateBpmFromDuration({ audibleSeconds: 1.5, sectionTempo: { bpm: 120 } })).toMatchObject({ bars: 1 })
    expect(estimateBpmFromDuration({ audibleSeconds: 40, sectionTempo: { bpm: 120 } })).toMatchObject({ bars: 16 })
  })

  it('leaves the tempo of a one-shot or of a whole song unknown', () => {
    // 0.2 s would read as 1 bar at 1200 BPM.
    expect(estimateBpmFromDuration({ audibleSeconds: 0.2, sectionTempo: { bpm: 120 } })).toBeUndefined()
    expect(estimateBpmFromDuration({ audibleSeconds: 120, sectionTempo: { bpm: 120 } })).toBeUndefined()
  })

  it('knows nothing from an empty or broken duration', () => {
    expect(estimateBpmFromDuration({ audibleSeconds: 0, sectionTempo: { bpm: 90 } })).toBeUndefined()
    expect(estimateBpmFromDuration({ audibleSeconds: Number.NaN, sectionTempo: { bpm: 90 } })).toBeUndefined()
  })
})

describe('loopTempoInSection', () => {
  const inSection = (bpm: Known<number>) => loopTempoInSection({ bpm, audibleSeconds: 10.67, sectionTempo: { bpm: 90 } })

  it('keeps a declared tempo and estimates an unknown one from the length', () => {
    expect(inSection(declared({ value: 120, by: 'file_name' }))).toEqual({ type: 'declared', bpm: 120 })
    expect(inSection(unknown)).toMatchObject({ type: 'estimated_from_duration', bars: 4 })
  })

  it('keeps an estimate made before, saying by what', () => {
    expect(inSection({ type: 'estimated', value: 88, by: 'api', confidence: 'low' })).toEqual({
      type: 'estimated',
      bpm: 88,
      by: 'api',
    })
  })
})

describe('correctBpm', () => {
  it('doubles or halves into a declaration of the user', () => {
    const estimated: Known<number> = { type: 'estimated', value: 90, by: 'duration', confidence: 'low' }
    expect(correctBpm({ bpm: estimated, correction: 'double' })).toEqual(ok({ type: 'declared', value: 180, by: 'user' }))
    expect(correctBpm({ bpm: estimated, correction: 'halve' })).toEqual(ok({ type: 'declared', value: 45, by: 'user' }))
  })

  it('leaves an unknown tempo unknown', () => {
    expect(correctBpm({ bpm: unknown, correction: 'double' })).toEqual(ok(unknown))
  })

  it('refuses to go past 20 or 400 BPM', () => {
    expect(correctBpm({ bpm: declared({ value: 30, by: 'user' }), correction: 'halve' })).toEqual(
      failed({ type: 'bpm_out_of_range', min: 20, max: 400 }),
    )
    expect(correctBpm({ bpm: declared({ value: 300, by: 'user' }), correction: 'double' }).type).toBe('failed')
  })
})

describe('declareBpm', () => {
  it('takes a tempo from 20 to 400 BPM, and nothing else', () => {
    expect(declareBpm(100)).toEqual(ok({ type: 'declared', value: 100, by: 'user' }))
    expect([1000, 0.3, 0, Number.NaN].map((bpm) => declareBpm(bpm).type)).toEqual(Array(4).fill('failed'))
  })
})
