import { describe, expect, it } from 'vitest'
import { genreIn, genreStateIn, typedGenre } from './genre.ts'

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

describe('genreStateIn', () => {
  it('declares the genre found with its source, else leaves it unknown', () => {
    expect(genreStateIn({ text: 'Trap Hats', source: 'file_name' })).toEqual({
      type: 'declared',
      genre: 'trap',
      source: 'file_name',
    })
    expect(genreStateIn({ text: 'Field recording', source: 'brief' })).toEqual({ type: 'unknown' })
  })
})

describe('typedGenre', () => {
  it('declares any tag typed by hand, spellings of the vocabulary as their genre', () => {
    expect(typedGenre('  LoFi ')).toEqual({ type: 'declared', genre: 'lo-fi', source: 'manual' })
    expect(typedGenre('Boom-Bap')).toEqual({ type: 'declared', genre: 'boom bap', source: 'manual' })
    expect(typedGenre('City  Pop')).toEqual({ type: 'declared', genre: 'city pop', source: 'manual' })
  })

  it('clears the genre when left blank', () => {
    expect(typedGenre('   ')).toEqual({ type: 'unknown' })
  })
})
