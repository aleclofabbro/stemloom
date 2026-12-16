import { describe, expect, it } from 'vitest'
import { declaredGenreIn, genreIn, typedGenre } from './genre.ts'

describe('genreIn', () => {
  it.each([
    ['LoFi_Keys_85bpm', 'lo-fi'],
    ['lo-fi piano', 'lo-fi'],
    ['Lo Fi Rhodes', 'lo-fi'],
    ['BoomBap Drums 90BPM', 'boom bap'],
    ['tight boom-bap drums', 'boom bap'],
    ['Deep House Chords 124 BPM', 'house'],
    ['DnB Break 174', 'drum and bass'],
    ['smooth R&B keys', 'r&b'],
  ])('reads %s as %s', (text, genre) => {
    expect(genreIn(text)).toBe(genre)
  })

  it('takes the first genre written when the text names several', () => {
    expect(genreIn('lo-fi hip hop')).toBe('lo-fi')
    expect(genreIn('hip hop with a lo-fi feel')).toBe('hip hop')
  })

  it('reads whole words only, and nothing outside the vocabulary', () => {
    expect(genreIn('Warehouse Pad')).toBeUndefined()
    expect(genreIn('Trapped in amber')).toBeUndefined()
    expect(genreIn('dreamy cinematic strings')).toBeUndefined()
  })
})

describe('declaredGenreIn', () => {
  it('declares the genre found with its source, else leaves it unknown', () => {
    expect(declaredGenreIn({ text: 'Trap Hats', by: 'file_name' })).toEqual({
      type: 'declared',
      value: 'trap',
      by: 'file_name',
    })
    expect(declaredGenreIn({ text: 'Field recording', by: 'brief' })).toEqual({ type: 'unknown' })
  })
})

describe('typedGenre', () => {
  it('declares any tag typed by hand, spellings of the vocabulary as their genre', () => {
    expect(typedGenre('  LoFi ')).toEqual({ type: 'declared', value: 'lo-fi', by: 'user' })
    expect(typedGenre('Boom-Bap')).toEqual({ type: 'declared', value: 'boom bap', by: 'user' })
    expect(typedGenre('City  Pop')).toEqual({ type: 'declared', value: 'city pop', by: 'user' })
  })

  it('clears the genre when left blank', () => {
    expect(typedGenre('   ')).toEqual({ type: 'unknown' })
  })
})
