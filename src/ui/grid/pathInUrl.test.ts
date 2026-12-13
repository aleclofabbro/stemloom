import { describe, expect, it } from 'vitest'
import { hashOfPath, pathOfHash } from './pathInUrl.ts'

describe('the level of the view in the address', () => {
  const path = [
    { sectionId: 'c1o-3', trackId: '9b2e/x y' },
    { sectionId: 'A:B', trackId: 't' },
  ]

  it('leaves the address bare for the song itself', () => {
    expect(hashOfPath([])).toBe('')
    expect(pathOfHash('')).toEqual([])
    expect(pathOfHash('#')).toEqual([])
  })

  it('reads back the path it wrote, whatever the ids hold', () => {
    expect(pathOfHash(hashOfPath(path))).toEqual(path)
    expect(hashOfPath([{ sectionId: 's', trackId: 't' }])).toBe('#/s:t')
  })

  it('shows the song for a hash that names no path', () => {
    expect(['#about', '#/s', '#/s:t:u', '#/:t', '#/s:t/broken', '#/%E0%A4%A:t'].map(pathOfHash)).toEqual(Array(6).fill([]))
  })
})
