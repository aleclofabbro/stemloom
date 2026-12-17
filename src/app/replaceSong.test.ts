import { describe, expect, it } from 'vitest'
import { foldFacts, type Fact } from '../domain/facts.ts'
import { emptyGrid, inheritedParams, own, type Grid } from '../domain/grid.ts'
import { unknownMetadata } from '../domain/fragment.ts'
import { unknownKey } from '../domain/key.ts'
import { replaceSong } from './replaceSong.ts'
import { testPorts } from './testPorts.ts'

const imported: Fact = {
  type: 'fragment_imported',
  at: '2026-12-13T09:00:00.000Z',
  fileName: 'a.wav',
  tags: [],
  fragment: { id: 'a', name: 'a', audio: { id: 'a', format: 'wav', audibleSeconds: 4 }, metadata: unknownMetadata },
}

const next: Grid = {
  tracks: [{ id: 't', name: 'Drums' }],
  sections: [
    {
      id: 's',
      name: 'Verse',
      bars: 8,
      tempo: own({ bpm: 90 }),
      key: own(unknownKey),
      cells: {
        t: {
          type: 'section',
          grid: {
            tracks: [{ id: 'u', name: 'Inner' }],
            sections: [
              { id: 'v', name: 'A', bars: 4, tempo: own({ bpm: 90 }), key: own(unknownKey), cells: { u: { type: 'loop', fragmentId: 'a' } } },
            ],
            params: inheritedParams,
          },
        },
      },
    },
  ],
  params: { tempo: own({ bpm: 90 }), key: own(unknownKey) },
}

describe('replaceSong', () => {
  it('records the edits as facts that fold into the new song', async () => {
    const ports = await testPorts()
    await ports.store.appendFact(imported)
    const facts = await replaceSong({ ports, song: emptyGrid, next })
    expect(facts.every(({ type }) => type === 'grid_edited')).toBe(true)
    const project = foldFacts(await ports.store.readFacts())
    expect(project.song).toEqual(next)
    expect(project.rejected).toEqual([])
  })

  it('throws and records nothing when the new grid cannot be built', async () => {
    const ports = await testPorts()
    const broken: Grid = { ...next, sections: next.sections.map((section) => ({ ...section, bars: 0 })) }
    await expect(replaceSong({ ports, song: emptyGrid, next: broken })).rejects.toThrow(/add_section/)
    expect(await ports.store.readFacts()).toEqual([])
  })
})
