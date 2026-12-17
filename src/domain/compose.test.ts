import { describe, expect, it } from 'vitest'
import {
  composeSong,
  defaultComplexity,
  defaultSeed,
  loopCellsIn,
  loopsToCompose,
  type Complexity,
  type ComposeSongInput,
  type Composition,
} from './compose.ts'
import { unknownMetadata, type Fragment, type FragmentMetadata } from './fragment.ts'
import { cellAt, inheritedParams, own, type Cell, type Grid, type SectionParams } from './grid.ts'
import { declaredKey, readKey } from './key.ts'
import { declared, valueOf } from './known.ts'
import { planGrid } from './renderPlan.ts'

const fragment = (id: string, metadata: Partial<FragmentMetadata>): Fragment => ({
  id,
  name: id,
  origin: { type: 'imported', fileName: `${id}.wav` },
  audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: 8 },
  metadata: { ...unknownMetadata, ...metadata },
  addedAt: '2026-12-13T10:00:00Z',
  tags: [],
})

const am = readKey('Am')
if (am === undefined) throw new Error('key')

const lofi = declared({ value: 'lo-fi', by: 'file_name' })
const house = declared({ value: 'house', by: 'user' })
const bpm = (value: number) => declared({ value, by: 'file_name' })
const playedBy = (instrument: string) => declared({ value: instrument, by: 'file_name' })

const library: readonly Fragment[] = [
  ...['drums', 'bass', 'keys'].flatMap((instrument) =>
    [1, 2, 3].map((n) =>
      fragment(`lofi-${instrument}-${String(n)}`, { genre: lofi, instrument: playedBy(instrument), bpm: bpm(84 + n * 2), key: declared({ value: am, by: 'file_name' }) }),
    ),
  ),
  fragment('house-drums', { genre: house, instrument: playedBy('drums'), bpm: bpm(124) }),
  fragment('house-chords', { genre: house, instrument: playedBy('keys'), bpm: bpm(124) }),
  fragment('untagged', {}),
]

const compose = (overrides: Partial<ComposeSongInput> = {}, complexity: Partial<Complexity> = {}) =>
  composeSong({
    library,
    filter: { genre: 'lo-fi' },
    seed: defaultSeed,
    ...overrides,
    complexity: { ...defaultComplexity, ...complexity },
  })

const composed = (outcome: ReturnType<typeof composeSong>): Composition => {
  if (outcome.type !== 'ok') throw new Error(`expected a composition, got ${outcome.error.type}`)
  return outcome.value
}

const cellsOf = (grid: Grid): readonly Cell[] =>
  grid.sections.flatMap((section) => grid.tracks.map(({ id }) => cellAt({ section, trackId: id })))

const depthOf = (grid: Grid): number =>
  Math.max(0, ...cellsOf(grid).map((cell) => (cell.type === 'section' ? 1 + depthOf(cell.grid) : 0)))

const fragmentIdsIn = (grid: Grid): readonly string[] =>
  cellsOf(grid).flatMap((cell) => {
    if (cell.type === 'loop') return [cell.fragmentId]
    return cell.type === 'section' ? fragmentIdsIn(cell.grid) : []
  })

describe('composeSong', () => {
  it('gives the same song for the same seed, and another for another seed', () => {
    expect(compose()).toEqual(compose())
    expect(composed(compose({ seed: 7 })).grid).not.toEqual(composed(compose()).grid)
  })

  it('makes as many tracks and sections as asked', () => {
    const { grid } = composed(compose({}, { tracks: 3, sections: 6 }))
    expect(grid.tracks).toHaveLength(3)
    expect(grid.sections.map(({ name }) => name)).toEqual(['Intro', 'Verse', 'Chorus', 'Verse 2', 'Chorus 2', 'Outro'])
  })

  it.each([0, 1, 2] as const)('nests sections exactly %i levels deep', (depth) => {
    expect(depthOf(composed(compose({}, { depth })).grid)).toBe(depth)
  })

  it('fits a nested grid in its cell: same tempo and key, bars that add up to the section', () => {
    const { grid } = composed(compose({}, { depth: 1, density: 1 }))
    const outer = grid.sections.find((section) => cellsOf({ ...grid, sections: [section] }).some(({ type }) => type === 'section'))
    const nested = outer === undefined ? undefined : Object.values(outer.cells).find((cell) => cell.type === 'section')
    if (outer === undefined || nested?.type !== 'section') throw new Error('expected a nested grid')
    expect(nested.grid.sections.reduce((bars, section) => bars + section.bars, 0)).toBe(outer.bars)
    expect(nested.grid.sections.every(({ tempo, key }) => tempo === outer.tempo && key === outer.key)).toBe(true)
  })

  it.each([
    [0, 0],
    [0.5, 8],
    [0.75, 12],
    [1, 16],
  ])('fills the share of cells the density says: %f of 16 is %i', (density, sounding) => {
    const { grid } = composed(compose({}, { tracks: 4, sections: 4, density }))
    expect(cellsOf(grid).filter(({ type }) => type !== 'empty')).toHaveLength(sounding)
  })

  it('keeps the same fragments in every section at variety 0', () => {
    const { grid } = composed(compose({}, { variety: 0, density: 1, depth: 0, sections: 5 }))
    grid.tracks.forEach(({ id }) => {
      const played = grid.sections.map((section) => cellAt({ section, trackId: id }))
      expect(new Set(played.map((cell) => (cell.type === 'loop' ? cell.fragmentId : cell.type))).size).toBe(1)
    })
  })

  it('changes fragment at every section at variety 1, when the track has another', () => {
    const { grid } = composed(compose({}, { variety: 1, density: 1, depth: 0, tracks: 3, sections: 4 }))
    grid.tracks.forEach(({ id }) => {
      const played = grid.sections.map((section) => cellAt({ section, trackId: id }))
      played.slice(1).forEach((cell, index) => {
        expect(cell).not.toEqual(played[index])
      })
    })
  })

  it('takes fragments of the genre only, one instrument per track', () => {
    const { grid } = composed(compose({}, { tracks: 3, depth: 0, density: 1 }))
    expect(fragmentIdsIn(grid).every((id) => id.startsWith('lofi-'))).toBe(true)
    expect(grid.tracks.map(({ name }) => name).sort()).toEqual(['Bass', 'Drums', 'Keys'])
  })

  it('sets the song tempo to the median of the fragments, and the key to the filter or the commonest', () => {
    const { grid } = composed(compose())
    expect(grid.params).toEqual({ tempo: own({ bpm: 88 }), key: own(declaredKey(am)) })
    const c = readKey('Cmaj')
    if (c === undefined) throw new Error('key')
    const inC = composed(compose({ filter: { genre: 'lo-fi', key: c } }))
    expect(inC.grid.params.key).toEqual(own({ type: 'declared', key: { tonic: 0, mode: 'major' } }))
  })

  it('leaves every section, nested ones included, following the song', () => {
    const { grid } = composed(compose({}, { depth: 2, density: 1 }))
    const everySection = (each: Grid): readonly SectionParams[] => [
      ...each.sections,
      ...each.sections.flatMap(({ cells }) => Object.values(cells).flatMap((cell) => (cell.type === 'section' ? everySection(cell.grid) : []))),
    ]
    const nestedGrids = grid.sections.flatMap(({ cells }) => Object.values(cells).flatMap((cell) => (cell.type === 'section' ? [cell.grid] : [])))
    expect(nestedGrids.length).toBeGreaterThan(0)
    expect(nestedGrids.map(({ params }) => params)).toEqual(nestedGrids.map(() => inheritedParams))
    expect(everySection(grid).every(({ tempo, key }) => tempo.type === 'inherited' && key.type === 'inherited')).toBe(true)
  })

  it('says when the fragments are fewer than the loop cells, and repeats them', () => {
    const outcome = composed(compose({ filter: { genre: 'house' } }, { depth: 0, density: 1 }))
    expect(outcome.supply).toEqual({ type: 'repeated', fragments: 2, loopCells: 16 })
    expect(composed(compose({}, { tracks: 2, sections: 2, depth: 0 })).supply).toEqual({ type: 'enough' })
    expect(loopCellsIn(outcome.grid)).toBe(16)
  })

  it('fails when no fragment passes the filters', () => {
    expect(compose({ filter: { genre: 'techno' } })).toEqual({ type: 'failed', error: { type: 'no_matching_fragments' } })
    expect(compose({ library: [] })).toEqual({ type: 'failed', error: { type: 'no_matching_fragments' } })
    expect(compose({ filter: { genre: 'lo-fi', bpmRange: { min: 120, max: 130 } } }).type).toBe('failed')
  })

  it('refuses a complexity out of range', () => {
    expect(compose({}, { tracks: 0 })).toEqual({
      type: 'failed',
      error: { type: 'complexity_out_of_range', field: 'tracks', min: 1, max: 8 },
    })
    expect(compose({}, { density: 1.5 }).type).toBe('failed')
    expect(compose({}, { sections: 2.5 }).type).toBe('failed')
  })
})

describe('composing a nested section', () => {
  const library = [fragment('one', { bpm: bpm(90) }), fragment('two', { bpm: bpm(90) })]
  const enclosing = { name: 'Verse', bars: 8, tempo: { bpm: 126 }, key: declaredKey(am) }
  const nested = (sections: number) => {
    const outcome = composeSong({ library, filter: {}, complexity: { ...defaultComplexity, sections, depth: 0 }, seed: 3, enclosing })
    if (outcome.type === 'failed') throw new Error(outcome.error.type)
    return outcome.value.grid.sections
  }

  it('follows the tempo and key of the section its cell is in, and lasts one pass of it', () => {
    const sections = nested(4)
    expect(sections.map(({ name, bars, tempo, key }) => ({ name, bars, tempo, key }))).toEqual(
      ['A', 'B', 'C', 'D'].map((name) => ({ name, bars: 2, ...inheritedParams })),
    )
  })

  it('never outlasts that section: fewer sections when it has fewer bars to share', () => {
    const total = (sections: number) => nested(sections).reduce((bars, section) => bars + section.bars, 0)
    expect(total(3)).toBe(6)
    expect(total(8)).toBe(8)
    const short = composeSong({ library, filter: {}, complexity: { ...defaultComplexity, sections: 8 }, seed: 3, enclosing: { ...enclosing, bars: 2 } })
    expect(short.type === 'ok' && short.value.grid.sections.map(({ bars }) => bars)).toEqual([1, 1])
  })
})

describe('composeSong, the roles of the tracks', () => {
  // The instrument of every fragment a grid plays, nested grids included.
  const instrumentsIn = (grid: Grid): readonly (string | undefined)[] =>
    grid.sections.flatMap((section) =>
      Object.values(section.cells).flatMap((cell: Cell) => {
        if (cell.type === 'loop') {
          const fragment = library.find(({ id }) => id === cell.fragmentId)
          return [fragment === undefined ? undefined : valueOf(fragment.metadata.instrument)]
        }
        return cell.type === 'section' ? instrumentsIn(cell.grid) : []
      }),
    )

  it('fills a nested section with the instrument of the track it sits in', () => {
    ;[1, 2, 3, 4, 5, 6, 7, 8].forEach((seed) => {
      const composed = compose({ seed }, { depth: 2 })
      if (composed.type === 'failed') throw new Error('composed')
      const { grid } = composed.value
      grid.sections.forEach((section) => {
        grid.tracks.forEach((track) => {
          const cell = cellAt({ section, trackId: track.id })
          if (cell.type !== 'section') return
          expect(new Set(instrumentsIn(cell.grid))).toEqual(new Set([track.name.toLowerCase().replace(/ \d+$/, '')]))
        })
      })
    })
  })
})

describe('composeSong, from the library filter', () => {
  const at = (id: string, seconds: number, metadata: Partial<FragmentMetadata> = {}, tags: readonly string[] = []): Fragment => ({
    ...fragment(id, metadata),
    audio: { id: `audio-${id}`, format: 'wav', audibleSeconds: seconds },
    tags,
  })
  const mixed: readonly Fragment[] = [
    ...library.map((each, index) => ({ ...each, tags: index % 2 === 0 ? ['dark'] : ['bright'] })),
    at('hit', 0.3, { genre: lofi }, ['dark']),
    at('long-take', 150, { genre: lofi }, ['dark']),
    { ...at('render', 8, { genre: lofi, bpm: bpm(88) }, ['dark']), origin: { type: 'rendered_song', from: 'Song', renderer: 'preview', seed: 1, transitions: 0 } },
    // Of unknown tempo, a loop at 120 BPM and no loop's length at the lo-fi tempo.
    at('odd', 1.6, { genre: lofi }, ['dark']),
  ]
  const filter = { genre: 'lo-fi', tags: { all: ['dark'], any: [], none: [] }, bpmRange: { min: 80, max: 95 } }
  const composeMixed = (seed: number) =>
    composed(composeSong({ library: mixed, filter, complexity: { ...defaultComplexity, depth: 2, density: 1 }, seed }))

  it('takes every cell from the loops the filter lets through', () => {
    const allowed = new Set(loopsToCompose({ library: mixed, filter }).map(({ id }) => id))
    expect([...allowed].every((id) => id.startsWith('lofi-'))).toBe(true)
    ;[1, 2, 3, 4, 5].forEach((seed) => {
      expect(fragmentIdsIn(composeMixed(seed).grid).every((id) => allowed.has(id))).toBe(true)
    })
  })

  it('never puts in a cell what is not a loop: one-shots, long takes, rendered songs', () => {
    ;[1, 2, 3, 4, 5].forEach((seed) => {
      const { grid } = composeMixed(seed)
      expect(JSON.stringify(planGrid({ grid, library: mixed }))).not.toContain('not_a_loop')
      expect(fragmentIdsIn(grid).some((id) => ['hit', 'long-take', 'render', 'odd'].includes(id))).toBe(false)
    })
  })

  it('gives the same song for the same seed and filter', () => {
    expect(composeMixed(4)).toEqual(composeMixed(4))
  })

  it('says when fragments pass the filter but none is a loop', () => {
    const outcome = composeSong({ library: mixed, filter: { genre: 'lo-fi', kind: 'one_shot' }, complexity: defaultComplexity, seed: 1 })
    expect(outcome).toEqual({ type: 'failed', error: { type: 'no_matching_loops', fragments: 1 } })
  })
})
