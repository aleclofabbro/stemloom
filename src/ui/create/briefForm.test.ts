import { describe, expect, it } from 'vitest'
import { initialLoopForm, initialSectionForm, loopBriefOf, sectionBriefOf } from './briefForm.ts'

describe('sectionBriefOf', () => {
  it('reads blank tempo and key as not said, and vocals with their language and lyrics', () => {
    expect(
      sectionBriefOf({ ...initialSectionForm, style: 'house', bpm: ' ', vocals: true, lyrics: 'la la' }),
    ).toEqual({
      style: 'house',
      instruments: '',
      mood: '',
      bpm: undefined,
      key: undefined,
      bars: 4,
      voice: { type: 'vocals', language: 'English', lyrics: 'la la' },
    })
  })
})

describe('loopBriefOf', () => {
  it('reads the key by its short name, and a blank tempo as none given', () => {
    const brief = loopBriefOf({ ...initialLoopForm, key: 'F#m', bpm: '' })
    expect(brief.key).toEqual({ tonic: 6, mode: 'minor' })
    expect(brief.bpm).toBeUndefined()
  })
})
