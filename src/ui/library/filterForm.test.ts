import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment } from '../../domain/fragment.ts'
import { emptyFilterForm, instrumentsIn, isFiltering, libraryFilterOf } from './filterForm.ts'

describe('libraryFilterOf', () => {
  it('filters nothing from blank fields', () => {
    expect(libraryFilterOf({ ...emptyFilterForm, text: '  ' })).toEqual({})
    expect(isFiltering(emptyFilterForm)).toBe(false)
  })

  it('reads every field', () => {
    expect(libraryFilterOf({ text: 'sub', bpmMin: '85', bpmMax: '95', key: 'Am', instrument: 'bass' })).toEqual({
      text: 'sub',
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
      ({ metadata: { ...unknownMetadata, instrument } }) as Fragment
    expect(instrumentsIn([fragment('pad'), fragment('Bass'), fragment(undefined), fragment('bass')])).toEqual([
      'bass',
      'pad',
    ])
  })
})
