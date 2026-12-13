import { describe, expect, it } from 'vitest'
import { createFakeGeneration } from '../adapters/api/fakeGeneration.ts'
import { planLoop, planSection } from '../domain/brief.ts'
import { foldFacts } from '../domain/facts.ts'
import { generateLoop, generateSection, separateStemsOf } from './generate.ts'
import { testPorts } from './testPorts.ts'

const loopPlan = planLoop({ description: 'boom-bap drums', bpm: 90, key: undefined, bars: 4 })
const sectionPlan = planSection({
  style: 'lo-fi',
  instruments: 'keys',
  mood: '',
  bpm: 90,
  key: undefined,
  seconds: 8,
  voice: { type: 'instrumental' },
})
if (loopPlan.type !== 'ok' || sectionPlan.type !== 'ok') throw new Error('plans')

describe('generateLoop', () => {
  it('stores the loop with the metadata the brief declared', async () => {
    const ports = await testPorts()
    const result = await generateLoop({ ports, generation: createFakeGeneration(), plan: loopPlan.value })
    expect(result.type).toBe('ok')
    const [loop] = foldFacts(await ports.store.readFacts()).library
    expect(loop?.origin).toEqual({ type: 'generated_loop', brief: loopPlan.value.request.description })
    expect(loop?.metadata).toEqual(loopPlan.value.metadata)
    expect(loop?.audio.audibleSeconds).toBeCloseTo(10.67, 2)
  })

  it('gives back the generator failure and records nothing', async () => {
    const ports = await testPorts()
    const failure = { type: 'quota_exhausted', message: 'No credits left.' } as const
    const generation = createFakeGeneration({ failures: { generateLoop: failure } })
    expect(await generateLoop({ ports, generation, plan: loopPlan.value })).toEqual({ type: 'failed', error: failure })
    expect(await ports.store.readFacts()).toEqual([])
  })
})

describe('separateStemsOf', () => {
  it('adds two stems of a section, inheriting its metadata, with the stem as instrument', async () => {
    const ports = await testPorts()
    const generation = createFakeGeneration()
    await generateSection({ ports, generation, plan: sectionPlan.value })
    const [section] = foldFacts(await ports.store.readFacts()).library
    if (section === undefined) throw new Error('no section')
    const result = await separateStemsOf({ ports, generation, parent: section })
    expect(result.type === 'ok' ? result.value.silentStems : result).toEqual([])
    const stems = foldFacts(await ports.store.readFacts()).library.slice(1)
    expect(stems.map(({ name, origin, metadata }) => [name, origin, metadata.bpm, metadata.instrument])).toEqual([
      ['Lo-fi · vocals', { type: 'stem_of', parentId: section.id, stemName: 'vocals' }, section.metadata.bpm, 'vocals'],
      [
        'Lo-fi · instrumental',
        { type: 'stem_of', parentId: section.id, stemName: 'instrumental' },
        section.metadata.bpm,
        'instrumental',
      ],
    ])
  })
})
