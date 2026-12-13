import { describe, expect, it } from 'vitest'
import { createLruCache } from './lruCache.ts'

// Counts how many times each key was loaded.
const countingLoads = () => {
  const loads = new Map<string, number>()
  return {
    loads,
    get: (cache: ReturnType<typeof createLruCache<string>>, key: string, cost = 1) =>
      cache.get({
        key,
        cost,
        load: () => {
          loads.set(key, (loads.get(key) ?? 0) + 1)
          return Promise.resolve(key.toUpperCase())
        },
      }),
  }
}

describe('createLruCache', () => {
  it('loads a value once and shares it', async () => {
    const cache = createLruCache<string>({ budget: 10 })
    const { loads, get } = countingLoads()
    expect(await get(cache, 'a')).toBe('A')
    expect(await get(cache, 'a')).toBe('A')
    expect(loads.get('a')).toBe(1)
  })

  it('drops the least recently used values over the budget', async () => {
    const cache = createLruCache<string>({ budget: 2 })
    const { loads, get } = countingLoads()
    await get(cache, 'a')
    await get(cache, 'b')
    await get(cache, 'a')
    await get(cache, 'c')
    await get(cache, 'a')
    await get(cache, 'b')
    expect([loads.get('a'), loads.get('b'), loads.get('c')]).toEqual([1, 2, 1])
  })

  it('keeps the newest value even when it alone is over the budget', async () => {
    const cache = createLruCache<string>({ budget: 2 })
    const { loads, get } = countingLoads()
    await get(cache, 'big', 5)
    await get(cache, 'big', 5)
    expect(loads.get('big')).toBe(1)
  })

  it('does not keep work that failed', async () => {
    const cache = createLruCache<string>({ budget: 2 })
    const failing = cache.get({ key: 'a', cost: 1, load: () => Promise.reject(new Error('no')) })
    await expect(failing).rejects.toThrow('no')
    expect(await cache.get({ key: 'a', cost: 1, load: () => Promise.resolve('second try') })).toBe('second try')
  })

  it('forgets everything when cleared', async () => {
    const cache = createLruCache<string>({ budget: 10 })
    const { loads, get } = countingLoads()
    await get(cache, 'a')
    cache.clear()
    await get(cache, 'a')
    expect(loads.get('a')).toBe(2)
  })
})
