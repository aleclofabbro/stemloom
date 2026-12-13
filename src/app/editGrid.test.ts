import { describe, expect, it } from 'vitest'
import { emptyGrid } from '../domain/grid.ts'
import { editGrid } from './editGrid.ts'
import { testPorts } from './testPorts.ts'

describe('editGrid', () => {
  it('records an edit that applies as a fact', async () => {
    const ports = await testPorts()
    const edit = { type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } } as const
    const result = await editGrid({ ports, song: emptyGrid, edit })
    const fact = { type: 'grid_edited', at: ports.now(), edit }
    expect(result).toEqual({ type: 'ok', value: fact })
    expect(await ports.store.readFacts()).toEqual([fact])
  })

  it('gives back the problem of an edit that does not apply, and records nothing', async () => {
    const ports = await testPorts()
    const result = await editGrid({ ports, song: emptyGrid, edit: { type: 'remove_track', path: [], trackId: 'ghost' } })
    expect(result).toEqual({ type: 'failed', error: { type: 'track_not_found', trackId: 'ghost' } })
    expect(await ports.store.readFacts()).toEqual([])
  })
})
