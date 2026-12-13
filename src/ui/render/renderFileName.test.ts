import { describe, expect, it } from 'vitest'
import { renderFileName } from './renderFileName.ts'

describe('renderFileName', () => {
  it('names the file after the grid, the renderer and the format', () => {
    expect(renderFileName({ from: 'Verse / Drums', renderer: 'elevenmusic', format: 'mp3' })).toBe(
      'stemloom-verse-drums-elevenmusic.mp3',
    )
    expect(renderFileName({ from: 'Song', renderer: 'preview', format: 'wav' })).toBe('stemloom-song-preview.wav')
    expect(renderFileName({ from: '···', renderer: 'preview', format: 'wav' })).toBe('stemloom-song-preview.wav')
  })
})
