import { describe, expect, it } from 'vitest'
import { barsToSeconds, meterName, quartersPerBar, tempoOfBars, wholeBarsIn } from './bars.ts'

describe('barsToSeconds', () => {
  it('gives the length of 4 bars at 120 BPM', () => {
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 120 } })).toBe(8)
  })

  it('gives the length of 4 bars at 90 BPM', () => {
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 90 } })).toBeCloseTo(10.667, 3)
  })

  it('counts the quarter notes of the meter: 4 bars of 3/4 at 120 BPM last 6 s, of 6/8 the same', () => {
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 120 }, meter: { beats: 3, unit: 4 } })).toBe(6)
    expect(barsToSeconds({ bars: 4, tempo: { bpm: 120 }, meter: { beats: 6, unit: 8 } })).toBe(6)
  })
})

describe('tempoOfBars and wholeBarsIn', () => {
  it('read the same length in another meter', () => {
    expect(tempoOfBars({ bars: 4, seconds: 6, meter: { beats: 3, unit: 4 } }).bpm).toBe(120)
    expect(wholeBarsIn({ seconds: 6, tempo: { bpm: 120 }, meter: { beats: 3, unit: 4 } })).toBe(4)
    expect(wholeBarsIn({ seconds: 6, tempo: { bpm: 120 } })).toBe(3)
  })
})

describe('meters', () => {
  it('count quarters per bar, and are written as packs write them', () => {
    expect(([{ beats: 4, unit: 4 }, { beats: 7, unit: 8 }, { beats: 2, unit: 2 }] as const).map(quartersPerBar)).toEqual([4, 3.5, 4])
    expect(meterName({ beats: 6, unit: 8 })).toBe('6/8')
  })
})
