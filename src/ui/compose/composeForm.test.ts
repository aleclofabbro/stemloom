import { describe, expect, it } from 'vitest'
import { defaultComplexity } from '../../domain/compose.ts'
import { complexityOf, compositionFilterOf, initialComposeForm, isShapedByMore } from './composeForm.ts'

describe('composeForm', () => {
  it('starts from the default complexity, without filters', () => {
    expect(complexityOf(initialComposeForm)).toEqual(defaultComplexity)
    expect(compositionFilterOf(initialComposeForm)).toEqual({})
  })

  it('reads genre, tempo range and key', () => {
    expect(compositionFilterOf({ ...initialComposeForm, genre: 'lo-fi', bpmMin: '80', bpmMax: '95', key: 'Am' })).toEqual({
      genre: 'lo-fi',
      bpmRange: { min: 80, max: 95 },
      key: { tonic: 9, mode: 'minor' },
    })
  })

  it('knows when a field kept under More shapes the song', () => {
    expect(isShapedByMore({ ...initialComposeForm, genre: 'house', tracks: 6, seed: 9 })).toBe(false)
    expect(isShapedByMore({ ...initialComposeForm, key: 'Am' })).toBe(true)
    expect(isShapedByMore({ ...initialComposeForm, densityPercent: 40 })).toBe(true)
  })
})
