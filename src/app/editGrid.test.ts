import { describe, expect, it } from 'vitest'
import { emptyGrid } from '../domain/grid.ts'
import { editGrid } from './editGrid.ts'
import { testPorts } from './testPorts.ts'

describe('editGrid', () => {
  it('records an edit that applies as a fact', async () => {
    const ports = await testPorts()
    const edit = { type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } } as const
    const result = await editGrid({ ports, song: emptyGrid, edits: [edit] })
    const fact = { type: 'grid_edited', at: ports.now(), edit }
    expect(result).toEqual({ type: 'ok', value: [fact] })
    expect(await ports.store.readFacts()).toEqual([fact])
  })

  it('gives back the problem of an edit that does not apply, and records nothing', async () => {
    const ports = await testPorts()
    const result = await editGrid({ ports, song: emptyGrid, edits: [{ type: 'remove_track', path: [], trackId: 'ghost' }] })
    expect(result).toEqual({ type: 'failed', error: { type: 'track_not_found', trackId: 'ghost' } })
    expect(await ports.store.readFacts()).toEqual([])
  })

  it('records the edits of one gesture at the same moment, or none of them', async () => {
    const ports = await testPorts()
    const track = { type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } } as const
    const ghost = { type: 'remove_track', path: [], trackId: 'ghost' } as const
    expect((await editGrid({ ports, song: emptyGrid, edits: [track, ghost] })).type).toBe('failed')
    expect(await ports.store.readFacts()).toEqual([])
    const removed = { type: 'remove_track', path: [], trackId: 'drums' } as const
    await editGrid({ ports, song: emptyGrid, edits: [track, removed] })
    expect((await ports.store.readFacts()).map(({ at }) => at)).toEqual([ports.now(), ports.now()])
  })
})
