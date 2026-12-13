import { describe, expect, it } from 'vitest'
import {
  allKeys,
  declaredKey,
  keyName,
  keySpokenName,
  keysIn,
  readKey,
  shareNotes,
  transpositionFor,
  unknownKey,
  type MusicalKey,
} from './key.ts'

const key = (text: string): MusicalKey => {
  const read = readKey(text)
  if (read === undefined) throw new Error(`Not a key: ${text}`)
  return read
}

describe('readKey', () => {
  it.each([
    ['Am', 'Am'],
    ['C#min', 'C#m'],
    ['F maj', 'F'],
    ['Bb minor', 'A#m'],
    ['Ebm', 'D#m'],
    ['F♯ Major', 'F#'],
    ['Cmaj', 'C'],
  ])('reads %s as %s', (text, name) => {
    expect(keyName(key(text))).toBe(name)
  })

  it.each(['C', 'am', 'AM', 'H minor', 'Cmin7', ''])('does not read %j as a key', (text) => {
    expect(readKey(text)).toBeUndefined()
  })
})

describe('keysIn', () => {
  it('finds the keys inside a name, not in other words', () => {
    expect(keysIn('Drill 90BPM 4Bars Sub Loop Am').map(keyName)).toEqual(['Am'])
    expect(keysIn('Groove_C#min_bass').map(keyName)).toEqual(['C#m'])
    expect(keysIn('Ambient Emotional Drum FM Synth')).toEqual([])
  })
})

describe('transpositionFor', () => {
  const shift = (from: string, to: string) =>
    transpositionFor({ loopKey: declaredKey(key(from)), loopPitch: 'pitched', sectionKey: declaredKey(key(to)) })

  it('takes the shortest way, up or down', () => {
    expect(shift('Cmaj', 'Dmaj')).toEqual({ type: 'transpose', semitones: 2 })
    expect(shift('Cmaj', 'Bbmaj')).toEqual({ type: 'transpose', semitones: -2 })
    expect(shift('Cmaj', 'Gmaj')).toEqual({ type: 'transpose', semitones: -5 })
    expect(shift('Am', 'Em')).toEqual({ type: 'transpose', semitones: -5 })
  })

  it('goes down on a tritone', () => {
    expect(shift('Cmaj', 'F#maj')).toEqual({ type: 'transpose', semitones: -6 })
    expect(shift('F#maj', 'Cmaj')).toEqual({ type: 'transpose', semitones: -6 })
  })

  it('compares a minor and a major key through the relative major', () => {
    expect(shift('Am', 'Cmaj')).toEqual({ type: 'transpose', semitones: 0 })
    expect(shift('Am', 'Gmaj')).toEqual({ type: 'transpose', semitones: -5 })
    expect(shift('Cmaj', 'Em')).toEqual({ type: 'transpose', semitones: -5 })
  })

  it('keeps the loop as it is when a key is unknown, and says which', () => {
    expect(transpositionFor({ loopKey: unknownKey, loopPitch: 'pitched', sectionKey: declaredKey(key('Am')) })).toEqual({
      type: 'keep_original',
      reason: 'loop_key_unknown',
    })
    expect(transpositionFor({ loopKey: declaredKey(key('Am')), loopPitch: 'pitched', sectionKey: unknownKey })).toEqual({
      type: 'keep_original',
      reason: 'section_key_unknown',
    })
    expect(transpositionFor({ loopKey: unknownKey, loopPitch: 'pitched', sectionKey: unknownKey })).toEqual({
      type: 'keep_original',
      reason: 'section_key_unknown',
    })
  })
})

describe('shareNotes', () => {
  it('holds for the same key and for relative keys only', () => {
    expect(shareNotes({ a: key('Am'), b: key('Cmaj') })).toBe(true)
    expect(shareNotes({ a: key('Am'), b: key('Am') })).toBe(true)
    expect(shareNotes({ a: key('Am'), b: key('Amaj') })).toBe(false)
  })
})

describe('keySpokenName and allKeys', () => {
  it('says a key in words', () => {
    expect(keySpokenName(key('Bbm'))).toBe('A# minor')
    expect(keySpokenName(key('Cmaj'))).toBe('C major')
  })

  it('lists the 24 keys once each, each readable back from its name', () => {
    expect(allKeys).toHaveLength(24)
    expect(new Set(allKeys.map(keyName)).size).toBe(24)
    expect(allKeys.map((each) => readKey(keyName(each).endsWith('m') ? keyName(each) : `${keyName(each)}maj`))).toEqual(allKeys)
  })
})

describe('transpositionFor, unpitched', () => {
  it('never moves drums, whatever key they and the section declare', () => {
    expect(
      transpositionFor({ loopKey: declaredKey(key('Fm')), loopPitch: 'unpitched', sectionKey: declaredKey(key('Am')) }),
    ).toEqual({ type: 'keep_original', reason: 'unpitched' })
    expect(transpositionFor({ loopKey: unknownKey, loopPitch: 'unpitched', sectionKey: declaredKey(key('Am')) })).toEqual({
      type: 'keep_original',
      reason: 'unpitched',
    })
  })
})
