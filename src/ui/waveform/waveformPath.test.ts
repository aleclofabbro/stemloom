import { describe, expect, it } from 'vitest'
import { waveformPath } from './waveformPath.ts'

describe('waveformPath', () => {
  it('goes along the highs and back along the lows, filling the box', () => {
    expect(
      waveformPath([
        { min: -0.5, max: 0.5 },
        { min: -0.25, max: 0.25 },
      ]),
    ).toBe('M0.5,0L1.5,0.5L1.5,1.5L0.5,2Z')
  })

  it('draws silence as a thin line, and nothing without peaks', () => {
    expect(waveformPath([{ min: 0, max: 0 }])).toBe('M0.5,0.98L0.5,1.02Z')
    expect(waveformPath([])).toBe('')
  })
})
