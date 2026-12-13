import { describe, expect, it } from 'vitest'
import { wavFileName } from './wavFileName.ts'

describe('wavFileName', () => {
  it('names the file after what is exported', () => {
    expect(wavFileName('Song')).toBe('stemloom-song.wav')
    expect(wavFileName('Verse / Drums')).toBe('stemloom-verse-drums.wav')
  })

  it('falls back to a plain name when nothing is left of the label', () => {
    expect(wavFileName('★')).toBe('stemloom-mix.wav')
  })
})
