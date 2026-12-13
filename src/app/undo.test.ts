import { describe, expect, it } from 'vitest'
import { foldFacts } from '../domain/facts.ts'
import { emptyGrid } from '../domain/grid.ts'
import { editGrid } from './editGrid.ts'
import { testPorts } from './testPorts.ts'
import { redoStep, undoStep } from './undo.ts'

describe('undoStep and redoStep', () => {
  it('record the step back and forth in the log: a reload finds the song as it was left', async () => {
    const ports = await testPorts()
    await editGrid({ ports, song: emptyGrid, edits: [{ type: 'add_track', path: [], track: { id: 'drums', name: 'Drums' } }] })
    const edited = foldFacts(await ports.store.readFacts())
    expect((await undoStep({ ports, project: edited })).type).toBe('ok')
    const undone = foldFacts(await ports.store.readFacts())
    expect(undone.song).toEqual(emptyGrid)
    expect((await redoStep({ ports, project: undone })).type).toBe('ok')
    expect(foldFacts(await ports.store.readFacts()).song.tracks.map(({ id }) => id)).toEqual(['drums'])
    expect((await ports.store.readFacts()).map(({ type }) => type)).toEqual(['grid_edited', 'step_undone', 'step_redone'])
  })

  it('record nothing when there is no step to take back or again', async () => {
    const ports = await testPorts()
    const project = foldFacts([])
    expect(await undoStep({ ports, project })).toEqual({ type: 'failed', error: { type: 'nothing_to_undo' } })
    expect(await redoStep({ ports, project })).toEqual({ type: 'failed', error: { type: 'nothing_to_redo' } })
    expect(await ports.store.readFacts()).toEqual([])
  })
})
