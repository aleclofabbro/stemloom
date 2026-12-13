import { describe, expect, it } from 'vitest'
import { pitchOf } from './instrument.ts'

describe('pitchOf', () => {
  it('reads drums and percussion as unpitched, in any case', () => {
    expect(['drums', 'Hats', 'perc', 'KICK', 'snare'].map(pitchOf)).toEqual(Array(5).fill('unpitched'))
  })

  it('reads anything else, or nothing, as pitched', () => {
    expect(['bass', 'keys', 'vocals', 'fx', undefined].map(pitchOf)).toEqual(Array(5).fill('pitched'))
  })
})
