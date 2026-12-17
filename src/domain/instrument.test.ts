import { describe, expect, it } from 'vitest'
import { pitchOf, typedInstrument } from './instrument.ts'

describe('pitchOf', () => {
  it('reads drums and percussion as unpitched, in any case', () => {
    expect(['drums', 'Hats', 'perc', 'KICK', 'snare'].map(pitchOf)).toEqual(Array(5).fill('unpitched'))
  })

  it('reads anything else, or nothing, as pitched', () => {
    expect(['bass', 'keys', 'vocals', 'fx', undefined].map(pitchOf)).toEqual(Array(5).fill('pitched'))
  })
})

describe('typedInstrument', () => {
  it('declares what is typed, in lower case; blank clears it', () => {
    expect(typedInstrument('  Drums ')).toEqual({ type: 'declared', value: 'drums', by: 'user' })
    expect(typedInstrument('   ')).toEqual({ type: 'unknown' })
  })
})
