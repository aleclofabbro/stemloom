import { describe, expect, it } from 'vitest'
import { metadataV1 } from './metadataV1.ts'

const read = (value: unknown) => {
  const decoded = metadataV1(value)
  if (decoded.type === 'failed') throw new Error(JSON.stringify(decoded.error))
  return decoded.value
}

describe('metadataV1', () => {
  it('gives tempo and genre the source they were saved with, and the bars that of the tempo', () => {
    expect(
      read({
        bpm: { type: 'declared', bpm: 90, source: 'file_name' },
        key: { type: 'declared', key: { tonic: 9, mode: 'minor' } },
        bars: 4,
        instrument: 'bass',
        genre: { type: 'declared', genre: 'drill', source: 'manual' },
      }),
    ).toEqual({
      bpm: { type: 'declared', value: 90, by: 'file_name' },
      bars: { type: 'declared', value: 4, by: 'file_name' },
      meter: { type: 'unknown' },
      key: { type: 'declared', value: { tonic: 9, mode: 'minor' }, by: 'unrecorded' },
      instrument: { type: 'declared', value: 'bass', by: 'unrecorded' },
      genre: { type: 'declared', value: 'drill', by: 'user' },
      conform: 'keep',
    })
  })

  it('reads a tempo typed by hand as declared by the user', () => {
    expect(read({ bpm: { type: 'declared', bpm: 70, source: 'manual' }, key: { type: 'unknown' } }).bpm).toEqual({
      type: 'declared',
      value: 70,
      by: 'user',
    })
  })

  it('reads a tempo guessed from the length as a rough estimate, and bars without a tempo as unrecorded', () => {
    const { bpm, bars } = read({ bpm: { type: 'estimated_from_duration', bpm: 88, bars: 4 }, key: { type: 'unknown' }, bars: 4 })
    expect(bpm).toEqual({ type: 'estimated', value: 88, by: 'duration', confidence: 'low' })
    expect(bars).toEqual({ type: 'declared', value: 4, by: 'unrecorded' })
  })

  it('refuses what is not metadata of the first shape', () => {
    expect(metadataV1({ bpm: { type: 'declared', value: 90, by: 'user' }, key: { type: 'unknown' } }).type).toBe('failed')
  })
})
