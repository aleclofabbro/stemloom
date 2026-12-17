import { describe, expect, it } from 'vitest'
import { checkClipTweak, checkLoopTweak, noClipTweak, noLoopTweak, performanceOf, speedOf } from './tweak.ts'

describe('performanceOf', () => {
  it('is nothing when neither the cell nor the clip changes anything', () => {
    expect(performanceOf({ cell: undefined, clip: undefined })).toBeUndefined()
    expect(performanceOf({ cell: noLoopTweak, clip: noClipTweak })).toBeUndefined()
    // Half time and its own key change the fit, not how the audio is made after it.
    expect(performanceOf({ cell: { ...noLoopTweak, time: 'half', pitch: 'keep' }, clip: undefined })).toBeUndefined()
  })

  it('adds the gains of the clip and the cell, with the cell’s semitones and the clip’s formants', () => {
    expect(performanceOf({ cell: { ...noLoopTweak, semitones: -2, gainDb: 3 }, clip: { gainDb: -6, formants: true } })).toEqual({
      semitones: -2,
      gainDb: -3,
      formants: true,
    })
  })
})

describe('checking a tweak', () => {
  it('takes whole semitones up to an octave either way, and a gain from -24 to +12 dB', () => {
    expect(checkLoopTweak({ ...noLoopTweak, semitones: -12, gainDb: 12 }).type).toBe('ok')
    expect(checkLoopTweak({ ...noLoopTweak, semitones: 12.5 }).type).toBe('failed')
    expect(checkLoopTweak({ ...noLoopTweak, gainDb: -25 }).type).toBe('failed')
    expect(checkClipTweak({ gainDb: 12.5, formants: false }).type).toBe('failed')
  })
})

describe('speedOf', () => {
  it('is half for half time and twice for double time', () => {
    expect([speedOf('normal'), speedOf('half'), speedOf('double')]).toEqual([1, 0.5, 2])
  })
})
