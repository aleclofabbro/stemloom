import { describe, expect, it } from 'vitest'
import { audibleRange, audibleSeconds } from './silence.ts'

describe('audibleRange', () => {
  it('trims the quiet samples at both edges', () => {
    const samples = Float32Array.from([0, 0.0001, -0.5, 0, 0.3, 0.0002, 0])
    expect(audibleRange({ samples, threshold: 0.001 })).toEqual({ type: 'audible', start: 2, end: 5 })
  })

  it('takes plain arrays too', () => {
    expect(audibleRange({ samples: [0.9, 0.9], threshold: 0.001 })).toEqual({ type: 'audible', start: 0, end: 2 })
  })

  it('finds nothing in silence', () => {
    expect(audibleRange({ samples: [0, 0.0001, 0], threshold: 0.001 })).toEqual({ type: 'silent' })
    expect(audibleRange({ samples: [], threshold: 0.001 })).toEqual({ type: 'silent' })
  })
})

describe('audibleSeconds', () => {
  it('gives the length of the range', () => {
    expect(audibleSeconds({ range: { type: 'audible', start: 100, end: 44_200 }, sampleRate: 44_100 })).toBe(1)
    expect(audibleSeconds({ range: { type: 'silent' }, sampleRate: 44_100 })).toBe(0)
  })
})
