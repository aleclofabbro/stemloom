import { describe, expect, it } from 'vitest'
import { defaultComplexity, loopCellsIn } from '../domain/compose.ts'
import { demoLoops, demoStartGenre } from '../domain/demoPack.ts'
import { emptyProject, foldFacts } from '../domain/facts.ts'
import { genreValueOf } from '../domain/genre.ts'
import { addDemoPack, composeFromDemoPack, lacksDemoLoops } from './demoPack.ts'
import { testPorts } from './testPorts.ts'

describe('addDemoPack', () => {
  it('brings every loop of the pack into the library, marked as demo, with its audio', async () => {
    const ports = await testPorts()
    await addDemoPack({ ports, library: [] })
    const { library, rejected } = foldFacts(await ports.store.readFacts())
    expect(rejected).toEqual([])
    expect(library.map(({ name }) => name)).toEqual(demoLoops.map(({ name }) => name))
    expect(library.every(({ origin }) => origin.type === 'demo')).toBe(true)
    expect(lacksDemoLoops(library)).toBe(false)
    expect(await ports.store.readAudio(library[0]?.audio.id ?? '')).toBeDefined()
  })

  it('adds only the loops that are missing', async () => {
    const ports = await testPorts()
    const first = await addDemoPack({ ports, library: [] })
    const { library } = foldFacts(first)
    expect(await addDemoPack({ ports, library: library.slice(1) })).toHaveLength(1)
    expect(await addDemoPack({ ports, library })).toEqual([])
  })
})

describe('composeFromDemoPack', () => {
  it('records the pack and a song made of its starting genre as one change', async () => {
    const ports = await testPorts()
    const start = await composeFromDemoPack({ ports, project: emptyProject, complexity: defaultComplexity, seed: 1 })
    if (start.type === 'failed') throw new Error(start.error.type)
    const stored = await ports.store.readFacts()
    expect(stored).toEqual(start.value.facts)
    const project = foldFacts(stored)
    expect(project.rejected).toEqual([])
    expect(project.song).toEqual(start.value.composition.grid)
    expect(loopCellsIn(project.song)).toBeGreaterThan(0)
    const used = new Set(JSON.stringify(project.song).match(/demo-[a-z-]+/g))
    const genres = project.library.filter(({ id }) => used.has(id)).map(({ metadata }) => genreValueOf(metadata.genre))
    expect(new Set(genres)).toEqual(new Set([demoStartGenre]))
  })

  it('records nothing when the composition cannot be made', async () => {
    const ports = await testPorts()
    const start = await composeFromDemoPack({
      ports,
      project: emptyProject,
      complexity: { ...defaultComplexity, tracks: 0 },
      seed: 1,
    })
    expect(start.type).toBe('failed')
    expect(await ports.store.readFacts()).toEqual([])
  })
})
