import { describe, expect, it } from 'vitest'
import { createFakeGeneration } from '../adapters/api/fakeGeneration.ts'
import { planLoop, planSection } from '../domain/brief.ts'
import { foldFacts } from '../domain/facts.ts'
import { valueOf } from '../domain/known.ts'
import { generateLoop, generateSection, separateStemsOf } from './generate.ts'
import { testPorts } from './testPorts.ts'

const loopPlan = planLoop({ description: 'boom-bap drums', bpm: 90, key: undefined, bars: 4 })
const sectionPlan = planSection({
  style: 'lo-fi',
  instruments: 'keys',
  mood: '',
  bpm: 90,
  key: undefined,
  bars: 4,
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

describe('generateSection', () => {
  it('stores the section with what the generator says of it, recorded at the same moment, under the brief', async () => {
    const ports = await testPorts()
    const result = await generateSection({ ports, generation: createFakeGeneration(), plan: sectionPlan.value })
    expect(result.type === 'ok' ? result.value.map(({ type }) => type) : result).toEqual(['section_generated', 'fragment_api_described'])
    const project = foldFacts(await ports.store.readFacts())
    const [section] = project.library
    expect(section?.generatorDescription).toMatchObject({ title: 'Fake Groove', genres: ['electronic', 'hip-hop'] })
    // The brief declared the tempo and genre: the generator's estimates stay out of their way.
    expect(section?.metadata.bpm).toEqual({ type: 'declared', value: 90, by: 'brief' })
    expect(section?.metadata.genre).toEqual(sectionPlan.value.metadata.genre)
    // Not a step: Undo does not take what was said away.
    expect(project.history.past).toEqual([])
  })
})

describe('separateStemsOf', () => {
  it('adds the stems of a section that sound, inheriting its metadata from it, with the stem as instrument', async () => {
    const ports = await testPorts()
    const generation = createFakeGeneration()
    await generateSection({ ports, generation, plan: sectionPlan.value })
    const [section] = foldFacts(await ports.store.readFacts()).library
    if (section === undefined) throw new Error('no section')
    const result = await separateStemsOf({ ports, generation, parent: section, variant: 'two_stems_v1' })
    // The fake's vocals are silent, like those of real instrumental music: left out, by name.
    expect(result.type === 'ok' ? result.value.silentStems : result).toEqual(['vocals'])
    const stems = foldFacts(await ports.store.readFacts()).library.slice(1)
    expect(stems.map(({ name, origin, metadata }) => [name, origin, metadata.bpm, metadata.instrument])).toEqual([
      [
        'Lo-fi · instrumental',
        { type: 'stem_of', parentId: section.id, stemName: 'instrumental' },
        { type: 'declared', value: 90, by: 'parent' },
        { type: 'declared', value: 'instrumental', by: 'separation' },
      ],
    ])
  })

  it('asks for six stems when told to', async () => {
    const ports = await testPorts()
    const generation = createFakeGeneration()
    await generateSection({ ports, generation, plan: sectionPlan.value })
    const [section] = foldFacts(await ports.store.readFacts()).library
    if (section === undefined) throw new Error('no section')
    await separateStemsOf({ ports, generation, parent: section, variant: 'six_stems_v1' })
    const stems = foldFacts(await ports.store.readFacts()).library.slice(1)
    expect(stems.map(({ metadata }) => valueOf(metadata.instrument))).toEqual(['drums', 'bass', 'guitar', 'piano', 'other'])
  })
})
