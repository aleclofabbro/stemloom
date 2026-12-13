import { describe, expect, it } from 'vitest'
import { createSeenTips, seenTipsOf } from './seenTips.ts'

describe('seen tips', () => {
  it('reads nothing seen from a storage that has nothing, or something else', () => {
    expect(seenTipsOf(null)).toEqual([])
    expect(seenTipsOf('not json')).toEqual([])
    expect(seenTipsOf('{"song":true}')).toEqual([])
  })

  it('keeps only the tips it knows', () => {
    expect(seenTipsOf('["undo","gone","song",3]')).toEqual(['song', 'undo'])
  })

  it('writes what it reads back', () => {
    const items = new Map<string, string>()
    const seen = createSeenTips({ getItem: (name) => items.get(name) ?? null, setItem: (name, value) => void items.set(name, value) })
    seen.write(['song', 'space'])
    expect(seen.read()).toEqual(['song', 'space'])
  })
})
