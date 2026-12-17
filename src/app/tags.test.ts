import { describe, expect, it } from 'vitest'
import { foldFacts, type Fact } from '../domain/facts.ts'
import { unknownMetadata } from '../domain/fragment.ts'
import { changeTags, renameTag, styleTag } from './tags.ts'
import { testPorts } from './testPorts.ts'

const demo = (id: string): Fact => ({
  type: 'demo_loop_added',
  at: '2026-12-13T09:00:00.000Z',
  fragment: { id, name: id, audio: { id, format: 'wav', audibleSeconds: 4 }, metadata: unknownMetadata },
  tags: [],
})

describe('tags, as the library records them', () => {
  it('tags, colours and renames, and a reload finds it all', async () => {
    const ports = await testPorts()
    await ports.store.appendFacts([demo('a'), demo('b')])
    await changeTags({ ports, fragmentIds: ['a', 'b'], add: ['drums'], remove: [] })
    await styleTag({ ports, tag: 'drums', color: 7 })
    const { library, tagColors } = foldFacts(await ports.store.readFacts())
    await renameTag({ ports, library, colors: tagColors, collections: [], from: 'drums', to: 'beats' })
    const reloaded = foldFacts(await ports.store.readFacts())
    expect(reloaded.library.map(({ tags }) => tags)).toEqual([['beats'], ['beats']])
    expect(reloaded.tagColors).toEqual({ drums: 7, beats: 7 })
  })

  it('records nothing for a rename that changes nothing', async () => {
    const ports = await testPorts()
    await ports.store.appendFacts([demo('a')])
    expect(await renameTag({ ports, library: foldFacts(await ports.store.readFacts()).library, colors: {}, collections: [], from: 'x', to: 'y' })).toEqual([])
    expect(await ports.store.readFacts()).toHaveLength(1)
  })
})
