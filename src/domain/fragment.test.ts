import { describe, expect, it } from 'vitest'
import {
  barsOfFragment,
  describedWith,
  meterPatch,
  stemMetadataOf,
  tempoPatch,
  typedBars,
  unknownMetadata,
  type FragmentMetadata,
} from './fragment.ts'
import type { Meter } from './bars.ts'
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

describe('tempoPatch', () => {
  const at180 = declared({ value: 180, by: 'user' })

  it('reads the bars again at the new tempo, as an estimate from the length', () => {
    expect(tempoPatch({ fragment: { metadata: at90, audio }, bpm: at180 })).toEqual({
      bpm: at180,
      bars: { type: 'estimated', value: 8, by: 'duration', confidence: 'high' },
    })
    expect(tempoPatch({ fragment: { metadata: at90, audio }, bpm: unknown })).toEqual({ bpm: unknown, bars: unknown })
  })

  it('leaves declared bars out of the change, whoever declared them: they are the anchor', () => {
    const byUser = declared({ value: 4, by: 'user' })
    const byName = declared({ value: 4, by: 'file_name' })
    expect(tempoPatch({ fragment: { metadata: { ...at90, bars: byUser }, audio }, bpm: at180 })).toEqual({ bpm: at180 })
    expect(tempoPatch({ fragment: { metadata: { ...at90, bars: byName }, audio }, bpm: at180 })).toEqual({ bpm: at180 })
  })
})

describe('describedWith', () => {
  it('changes the fields of the patch, and only those', () => {
    const genre = declared({ value: 'house', by: 'user' })
    expect(describedWith({ metadata: at90, patch: { genre } })).toEqual({ ...at90, genre })
  })
})

describe('stemMetadataOf', () => {
  it('inherits what the parent knows, declared by the parent, and names the instrument after the stem', () => {
    const parent: FragmentMetadata = {
      ...at90,
      bars: { type: 'estimated', value: 4, by: 'duration', confidence: 'high' },
      instrument: declared({ value: 'keys', by: 'user' }),
    }
    expect(stemMetadataOf({ parent, stemName: 'bass' })).toEqual({
      ...unknownMetadata,
      bpm: declared({ value: 90, by: 'parent' }),
      bars: parent.bars,
      instrument: declared({ value: 'bass', by: 'separation' }),
    })
  })
})

describe('typedBars', () => {
  it('declares whole bars within the limits, clears on blank, refuses the rest', () => {
    expect(typedBars(' 8 ')).toEqual({ type: 'ok', value: declared({ value: 8, by: 'user' }) })
    expect(typedBars('')).toEqual({ type: 'ok', value: unknown })
    expect(['2.5', '0', '300', 'four'].map((typed) => typedBars(typed).type)).toEqual(Array(4).fill('failed'))
  })
})

describe('meterPatch', () => {
  const threeFour = declared<Meter>({ value: { beats: 3, unit: 4 }, by: 'user' })

  it('reads bars estimated from the length again in the new meter', () => {
    const estimated = { type: 'estimated', value: 4, by: 'duration', confidence: 'high' } as const
    expect(meterPatch({ fragment: { metadata: { ...at90, bars: estimated }, audio }, meter: threeFour })).toEqual({
      meter: threeFour,
      bars: { ...estimated, value: 5 },
    })
  })

  it('leaves declared bars, and unknown ones, as they are', () => {
    const bars = declared({ value: 4, by: 'file_name' })
    expect(meterPatch({ fragment: { metadata: { ...at90, bars }, audio }, meter: threeFour })).toEqual({ meter: threeFour })
    expect(meterPatch({ fragment: { metadata: at90, audio }, meter: threeFour })).toEqual({ meter: threeFour })
  })
})
