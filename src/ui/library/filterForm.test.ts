import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment } from '../../domain/fragment.ts'
import { declaredIfAny } from '../../domain/known.ts'
import { emptyFilterForm, genresIn, instrumentsIn, isFiltering, libraryFilterOf } from './filterForm.ts'

describe('libraryFilterOf', () => {
  it('filters nothing from blank fields', () => {
    expect(libraryFilterOf({ ...emptyFilterForm, text: '  ' })).toEqual({})
    expect(isFiltering(emptyFilterForm)).toBe(false)
  })

  it('reads every field', () => {
    expect(
      libraryFilterOf({ text: 'sub', genre: 'drill', bpmMin: '85', bpmMax: '95', key: 'Am', instrument: 'bass' }),
    ).toEqual({
      text: 'sub',
      genre: 'drill',
      bpmRange: { min: 85, max: 95 },
      key: { tonic: 9, mode: 'minor' },
      instrument: 'bass',
    })
  })

  it('leaves the other BPM bound open, and ignores what is not a tempo', () => {
    expect(libraryFilterOf({ ...emptyFilterForm, bpmMin: '120' }).bpmRange).toEqual({
      min: 120,
      max: Number.POSITIVE_INFINITY,
    })
    expect(libraryFilterOf({ ...emptyFilterForm, bpmMax: '100' }).bpmRange).toEqual({ min: 0, max: 100 })
    expect(libraryFilterOf({ ...emptyFilterForm, bpmMin: 'fast', bpmMax: '-3' })).toEqual({})
  })
})

describe('instrumentsIn', () => {
  it('lists each instrument once, sorted', () => {
    const fragment = (instrument: string | undefined) =>
      ({ metadata: { ...unknownMetadata, instrument: declaredIfAny({ value: instrument, by: 'file_name' }) } }) as Fragment
    expect(instrumentsIn([fragment('pad'), fragment('Bass'), fragment(undefined), fragment('bass')])).toEqual([
      'bass',
      'pad',
    ])
  })
})

describe('genresIn', () => {
  it('lists each declared genre once, sorted', () => {
    const fragment = (genre: string | undefined) =>
      ({
        metadata: {
          ...unknownMetadata,
          genre: declaredIfAny({ value: genre, by: 'user' }),
        },
      }) as Fragment
    expect(genresIn([fragment('lo-fi'), fragment(undefined), fragment('house'), fragment('lo-fi')])).toEqual([
      'house',
      'lo-fi',
    ])
  })
})

describe('libraryFilterOf, bounds the wrong way round', () => {
  it('reads a lowest BPM above the highest as the range meant', () => {
    expect(libraryFilterOf({ ...emptyFilterForm, bpmMin: '120', bpmMax: '90' }).bpmRange).toEqual({ min: 90, max: 120 })
  })
})
