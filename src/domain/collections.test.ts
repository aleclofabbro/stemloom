import { describe, expect, it } from 'vitest'
import { collectionNamed, withCollection, withoutCollection } from './collections.ts'

describe('collections', () => {
  const dark = { name: 'Dark', filter: { genre: 'lo-fi' } }
  const slow = { name: 'Slow', filter: { bpmRange: { min: 60, max: 90 } } }

  it('names a collection by the text typed, trimmed', () => {
    expect(collectionNamed('  Dark   lo-fi ')).toBe('Dark lo-fi')
    expect(collectionNamed('   ')).toBeUndefined()
  })

  it('adds a collection after the others, or in the place of one of its name', () => {
    expect(withCollection({ collections: [dark], collection: slow })).toEqual([dark, slow])
    const darker = { name: 'Dark', filter: {} }
    expect(withCollection({ collections: [dark, slow], collection: darker })).toEqual([darker, slow])
  })

  it('removes a collection by its name', () => {
    expect(withoutCollection({ collections: [dark, slow], name: 'Dark' })).toEqual([slow])
  })
})
