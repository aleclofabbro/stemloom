import { describe, expect, it } from 'vitest'
import { threadsOfInstruments } from './thread.ts'

describe('threadsOfInstruments', () => {
  it('gives an instrument the same thread wherever its track lands', () => {
    expect(threadsOfInstruments(['Drums', 'bass', 'keys', 'pad'])).toEqual([0, 1, 2, 3])
    expect(threadsOfInstruments(['pad', 'keys', 'drums', 'bass'])).toEqual([3, 2, 0, 1])
  })

  it('gives a second track of the same family the next thread free', () => {
    expect(threadsOfInstruments(['drums', 'drums', 'bass'])).toEqual([0, 1, 2])
  })

  it('gives an instrument of no family, or none, a thread nobody wears', () => {
    expect(threadsOfInstruments(['bass', undefined, 'kazoo'])).toEqual([1, 0, 2])
  })

  it('repeats threads only when every one is worn', () => {
    const threads = threadsOfInstruments(['drums', 'bass', 'keys', 'pad', 'lead', 'drums'])
    expect(threads.slice(0, 5)).toEqual([0, 1, 2, 3, 4])
    expect(threads[5]).toBe(0)
  })
})
