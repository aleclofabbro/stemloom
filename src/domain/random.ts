// Chance from a seed: the same seed gives the same numbers, in any browser and
// in the tests. Mulberry32, a small 32-bit generator: enough for picking loops,
// not for anything secret.

/** A whole number from 0 to 2^32 − 1. */
export type Seed = number

/** A number from 0 (included) to 1 (excluded), the next one at every call. */
export type Random = () => number

/** Any number read as a seed: its whole part, wrapped into 32 bits. */
export const seedOf = (value: number): Seed => (Number.isFinite(value) ? Math.trunc(value) >>> 0 : 0)

/**
 * A source of chance that starts from the seed. It keeps its own state, so the
 * function that creates it stays pure: same seed, same sequence.
 */
export const seededRandom = (seed: Seed): Random => {
  let state = seedOf(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    return mulberry32Output(state) / 2 ** 32
  }
}

/**
 * The seed after this one: what "reshuffle" moves to. One more, so that it
 * reads as the next: neighbouring seeds already give unrelated songs, the
 * generator mixes them apart.
 */
export const nextSeed = (seed: Seed): Seed => seedOf(seedOf(seed) + 1)

// --- picking with chance ---------------------------------------------------------------------

/** A whole number from 0 to count − 1. */
export const randomIndex = ({ random, count }: { readonly random: Random; readonly count: number }): number =>
  Math.floor(random() * count)

export type PickInput<T> = { readonly random: Random; readonly items: readonly [T, ...T[]] }

export const pickOne = <T>({ random, items }: PickInput<T>): T =>
  items[randomIndex({ random, count: items.length })] ?? items[0]

/** True with the given probability, from 0 (never) to 1 (always). */
export const chance = ({ random, probability }: { readonly random: Random; readonly probability: number }): boolean =>
  random() < probability

/** The items in a random order: each one sorted by a random key. The list given is left as it is. */
export const shuffled = <T>({ random, items }: { readonly random: Random; readonly items: readonly T[] }): readonly T[] =>
  items
    .map((item) => ({ item, order: random() }))
    .sort((a, b) => a.order - b.order)
    .map(({ item }) => item)

// The mixing step of Mulberry32: a 32-bit state in, a 32-bit output out.
const mulberry32Output = (state: number): number => {
  let mixed = Math.imul(state ^ (state >>> 15), state | 1)
  mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
  return (mixed ^ (mixed >>> 14)) >>> 0
}
