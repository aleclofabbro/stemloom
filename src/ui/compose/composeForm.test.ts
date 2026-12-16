import { describe, expect, it } from 'vitest'
import { defaultComplexity } from '../../domain/compose.ts'
import { emptyFilterForm } from '../library/filterForm.ts'
import { complexityOf, initialComposeForm, isShapedByMore } from './composeForm.ts'

describe('composeForm', () => {
  it('starts from the default complexity', () => {
    expect(complexityOf(initialComposeForm)).toEqual(defaultComplexity)
  })

  it('knows when a field kept under More shapes the song, the tempo and key of the filter among them', () => {
    const shaped = (form: Partial<typeof initialComposeForm>, filter: Partial<typeof emptyFilterForm> = {}) =>
      isShapedByMore({ form: { ...initialComposeForm, ...form }, filter: { ...emptyFilterForm, ...filter } })
    expect(shaped({ tracks: 6, seed: 9 }, { genre: 'house' })).toBe(false)
    expect(shaped({}, { key: 'Am' })).toBe(true)
    expect(shaped({}, { bpmMin: '80' })).toBe(true)
    expect(shaped({ densityPercent: 40 })).toBe(true)
  })
})
