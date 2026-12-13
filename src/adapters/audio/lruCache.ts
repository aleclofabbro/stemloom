// Keeping the results of slow work, up to a budget: the least recently used
// ones go first. Values are promises, so work under way is shared too.

export type LruGetInput<T> = {
  readonly key: string
  /** What the value weighs against the budget, in the budget's unit. */
  readonly cost: number
  readonly load: () => Promise<T>
}

export type LruCache<T> = {
  readonly get: (input: LruGetInput<T>) => Promise<T>
  readonly clear: () => void
}

type Entry<T> = { readonly cost: number; readonly value: Promise<T> }

export const createLruCache = <T>({ budget }: { readonly budget: number }): LruCache<T> => {
  // A Map keeps insertion order: the first key is the least recently used.
  const entries = new Map<string, Entry<T>>()
  const loaded = ({ key, cost, load }: LruGetInput<T>): Entry<T> => {
    const value = load()
    // Work that failed is not kept: the next call tries again.
    value.catch(() => {
      if (entries.get(key)?.value === value) entries.delete(key)
    })
    return { cost, value }
  }
  // The newest entry stays, even when it alone is over the budget.
  const evictOldest = (newestKey: string) => {
    for (const key of entries.keys()) {
      if (totalCost(entries) <= budget) return
      if (key !== newestKey) entries.delete(key)
    }
  }
  return {
    get: (input) => {
      const entry = entries.get(input.key) ?? loaded(input)
      entries.delete(input.key)
      entries.set(input.key, entry)
      evictOldest(input.key)
      return entry.value
    },
    clear: () => {
      entries.clear()
    },
  }
}

const totalCost = <T>(entries: ReadonlyMap<string, Entry<T>>): number =>
  [...entries.values()].reduce((total, { cost }) => total + cost, 0)
