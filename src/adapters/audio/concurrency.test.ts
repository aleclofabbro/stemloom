import { describe, expect, it } from 'vitest'
import { limitConcurrency } from './concurrency.ts'

describe('limitConcurrency', () => {
  it('runs at most the given number of jobs at once, and all of them in the end', async () => {
    let running = 0
    let most = 0
    const job = limitConcurrency({
      limit: 2,
      run: async (value: number) => {
        most = Math.max(most, ++running)
        await new Promise((resolve) => setTimeout(resolve, 1))
        running--
        return value * 2
      },
    })
    expect(await Promise.all([1, 2, 3, 4, 5].map(job))).toEqual([2, 4, 6, 8, 10])
    expect(most).toBe(2)
  })

  it('gives a failed job its error and lets the next ones run', async () => {
    const job = limitConcurrency({
      limit: 1,
      run: (value: number) => (value === 1 ? Promise.reject(new Error('one')) : Promise.resolve(value)),
    })
    const [first, second] = await Promise.allSettled([job(1), job(2)])
    expect(first).toMatchObject({ status: 'rejected' })
    expect(second).toEqual({ status: 'fulfilled', value: 2 })
  })
})
