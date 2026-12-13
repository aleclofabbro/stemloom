import { describe, expect, it } from 'vitest'
import { nextSeed, seededRandom, seedOf, shuffled } from './random.ts'

const draws = (seed: number, count: number) => {
  const random = seededRandom(seed)
  return Array.from({ length: count }, () => random())
}

describe('seededRandom', () => {
  it('gives the same numbers for the same seed, from 0 up to 1', () => {
    expect(draws(42, 50)).toEqual(draws(42, 50))
    expect(draws(42, 50)).not.toEqual(draws(43, 50))
    expect(draws(42, 1000).every((value) => value >= 0 && value < 1)).toBe(true)
  })

  it('reads any number as a 32-bit seed', () => {
    expect(seedOf(-1)).toBe(2 ** 32 - 1)
    expect(seedOf(3.9)).toBe(3)
    expect(seedOf(Number.NaN)).toBe(0)
  })

  it('moves to another seed on reshuffle, the same way every time', () => {
    expect(nextSeed(1)).toBe(nextSeed(1))
    expect(nextSeed(1)).not.toBe(1)
    expect(Number.isInteger(nextSeed(1)) && nextSeed(1) >= 0 && nextSeed(1) < 2 ** 32).toBe(true)
  })
})

describe('shuffled', () => {
  it('keeps every item and leaves the list given as it was', () => {
    const items = [1, 2, 3, 4, 5, 6]
    const result = shuffled({ random: seededRandom(9), items })
    expect([...result].sort()).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4, 5, 6])
  })
})
