import { describe, expect, it } from 'vitest'
import { barsToSeconds } from './bars.ts'

describe('barsToSeconds', () => {
  it('gives the length of 4 bars at 120 BPM', () => {
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 120 } })).toBe(8)
  })

  it('gives the length of 4 bars at 90 BPM', () => {
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 90 } })).toBeCloseTo(10.667, 3)
  })
})
