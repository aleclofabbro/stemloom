import { describe, expect, it } from 'vitest'
import { barsOfFragment, unknownMetadata, withTempo, type FragmentMetadata } from './fragment.ts'
import { declared, unknown } from './known.ts'

// 4 bars of 4/4 at 90 BPM: 5 and a third of 3/4.
const audio = { id: 'a', format: 'wav', audibleSeconds: (4 * 4 * 60) / 90 } as const

const at90: FragmentMetadata = { ...unknownMetadata, bpm: declared({ value: 90, by: 'file_name' }) }

describe('barsOfFragment', () => {
  it('reads the bars from the length at the tempo, in the meter, when none are declared', () => {
    expect(barsOfFragment({ metadata: at90, audio })).toBe(4)
    expect(barsOfFragment({ metadata: { ...at90, meter: declared({ value: { beats: 3, unit: 4 }, by: 'user' }) }, audio })).toBe(
      5,
    )
  })

  it('says the bars declared, and nothing without bars or tempo', () => {
    expect(barsOfFragment({ metadata: { ...at90, bars: declared({ value: 2, by: 'user' }) }, audio })).toBe(2)
    expect(barsOfFragment({ metadata: unknownMetadata, audio })).toBeUndefined()
  })
})

describe('withTempo', () => {
  it('reads the bars again at the new tempo, as an estimate from the length', () => {
    const doubled = withTempo({ fragment: { metadata: at90, audio }, bpm: declared({ value: 180, by: 'user' }) })
    expect(doubled.bpm).toEqual({ type: 'declared', value: 180, by: 'user' })
    expect(doubled.bars).toEqual({ type: 'estimated', value: 8, by: 'duration', confidence: 'high' })
    expect(withTempo({ fragment: { metadata: at90, audio }, bpm: unknown }).bars).toEqual(unknown)
  })

  it('keeps the bars the user declared', () => {
    const bars = declared({ value: 4, by: 'user' })
    expect(withTempo({ fragment: { metadata: { ...at90, bars }, audio }, bpm: declared({ value: 180, by: 'user' }) }).bars).toBe(bars)
  })
})
