// Composing a song at random from the library: the loops that pass the
// library's filter, a few complexity parameters and a seed make a whole grid,
// tracks × sections with nested sections. Chance, not judgement: the result is
// a base already laid out, to correct by hand. Same seed, same song. Only
// loops go in: no one-shot, no section or song, nothing a cell cannot loop.

import type { Tempo } from './bars.ts'
import type { Fragment, FragmentId } from './fragment.ts'
import { kindOf } from './fragmentKind.ts'
import {
  inheritedParams,
  sectionLimits,
  songParamsOf,
  type Cell,
  type Grid,
  type GridParams,
  type Section,
  type SectionParams,
  type TempoAndKey,
  type Track,
} from './grid.ts'
import { declaredKey, keyName, unknownKey, type KeyState } from './key.ts'
import { valueOf } from './known.ts'
import { searchLibrary, type LibraryFilter } from './library.ts'
import { chance, pickOne, seededRandom, shuffled, type Random, type Seed } from './random.ts'
import { failed, ok, type Result } from './result.ts'
import { threadsOfInstruments } from './thread.ts'
import { timingOf } from './timing.ts'

// --- the input ---------------------------------------------------------------------------------

/** How deep sections go inside sections: none, or one or two levels. */
export type NestingDepth = 0 | 1 | 2

export type Complexity = {
  readonly tracks: number
  /** Sections of the song; a nested grid has two. */
  readonly sections: number
  readonly depth: NestingDepth
  /** The share of cells that sound, from 0 (all empty) to 1 (all full). */
  readonly density: number
  /** The chance that a track changes fragment from one section to the next: 0 keeps the same ones throughout. */
  readonly variety: number
}

export const complexityLimits = {
  tracks: { min: 1, max: 8 },
  sections: { min: 1, max: 8 },
  density: { min: 0, max: 1 },
  variety: { min: 0, max: 1 },
} as const

/** A first click already gives a song with some shape: four tracks, four sections, one level of nesting. */
export const defaultComplexity: Complexity = { tracks: 4, sections: 4, depth: 1, density: 0.75, variety: 0.5 }

export const defaultSeed: Seed = 1

export type ComposeSongInput = {
  readonly library: readonly Fragment[]
  /** The library's filter: a song is composed from the loops the library shows. A key in it is the song's. */
  readonly filter: LibraryFilter
  readonly complexity: Complexity
  readonly seed: Seed
  /**
   * For a grid nested in a cell, the section the cell is in, as it plays: the
   * grid then follows its tempo and key, and its sections together last one
   * pass of it, so that it plays there unchanged. None composes a song.
   */
  readonly enclosing?: EnclosingSection | undefined
}

/** The bars of the section a nested grid sits in, and the tempo and key it plays in. */
export type EnclosingSection = TempoAndKey & { readonly bars: number }

// --- the outcome -------------------------------------------------------------------------------

export type ComposeProblem =
  | { readonly type: 'no_matching_fragments' }
  /** Fragments pass the filter, but none is a loop: one-shots, sections, songs. */
  | { readonly type: 'no_matching_loops'; readonly fragments: number }
  | {
      readonly type: 'complexity_out_of_range'
      readonly field: keyof typeof complexityLimits
      readonly min: number
      readonly max: number
    }

/** Whether the fragments that passed the filters were enough to fill the loop cells without repeating. */
export type FragmentSupply =
  | { readonly type: 'enough' }
  | { readonly type: 'repeated'; readonly fragments: number; readonly loopCells: number }

export type Composition = { readonly grid: Grid; readonly supply: FragmentSupply }

export const composeSong = ({
  library,
  filter,
  complexity,
  seed,
  enclosing,
}: ComposeSongInput): Result<Composition, ComposeProblem> => {
  const problem = complexityProblem(complexity)
  if (problem !== undefined) return failed(problem)
  const fragments = searchLibrary({ fragments: library, filter })
  if (fragments.length === 0) return failed({ type: 'no_matching_fragments' })
  const loops = fragments.filter((fragment) => kindOf(fragment) === 'loop')
  // Every section of the song, nested ones included, plays in the same tempo: the song's, or the enclosing section's.
  const tempo = enclosing?.tempo ?? { bpm: songBpm(loops) }
  const [first, ...rest] = loops.filter((fragment) => loopsAt({ fragment, tempo }))
  if (first === undefined) return failed({ type: 'no_matching_loops', fragments: fragments.length })
  const composer = composerOf({ pool: [first, ...rest], complexity, seed })
  const grid = composeGrid({
    composer,
    tracks: complexity.tracks,
    sections:
      enclosing === undefined
        ? songSections({ composer, count: complexity.sections })
        : nestedSections({ enclosing, count: complexity.sections }),
    params: enclosing === undefined ? songParamsOf({ tempo, key: songKey({ composer, filter }) }) : inheritedParams,
    depth: complexity.depth,
  })
  return ok({ grid, supply: supplyOf({ fragments: composer.pool.length, grid }) })
}

export type LoopsToComposeInput = { readonly library: readonly Fragment[]; readonly filter: LibraryFilter }

/** The loops of the library a song is composed from: those the filter lets through. */
export const loopsToCompose = ({ library, filter }: LoopsToComposeInput): readonly Fragment[] =>
  searchLibrary({ fragments: library, filter }).filter((fragment) => kindOf(fragment) === 'loop')

type LoopsAtInput = { readonly fragment: Fragment; readonly tempo: Tempo }

// A loop of unknown tempo and bars is read from its length at the section's tempo: at some, it is no loop's length.
const loopsAt = ({ fragment: { metadata, audio }, tempo }: LoopsAtInput): boolean =>
  timingOf({ metadata, audibleSeconds: audio.audibleSeconds, sectionTempo: tempo }).type !== 'untimed'

// --- one grid, at any level ----------------------------------------------------------------------

type NonEmpty<T> = readonly [T, ...T[]]

/** What every level of the song is composed with: the same fragments, the same chance. */
type Composer = {
  readonly pool: NonEmpty<Fragment>
  readonly random: Random
  readonly newId: () => string
  readonly density: number
  readonly variety: number
}

type ComposeGridInput = {
  readonly composer: Composer
  readonly tracks: number
  readonly sections: readonly SectionParams[]
  /** The song's own tempo and key; a nested grid follows the section that holds it. */
  readonly params: GridParams
  readonly depth: number
}

/** Tracks with their fragments, then the sections: which cells sound, and which of those hold a nested grid. */
const composeGrid = ({ composer, tracks, sections, params, depth }: ComposeGridInput): Grid => {
  const lanes = lanesOf({ composer, count: tracks, sections: sections.length })
  const layout = layoutOf({ composer, tracks, sections: sections.length, depth })
  return {
    tracks: lanes.map(({ track }) => track),
    sections: sections.map((params, sectionIndex) =>
      composeSection({ composer, params, sectionIndex, lanes, layout, depth }),
    ),
    params,
  }
}

type ComposeSectionInput = {
  readonly composer: Composer
  readonly params: SectionParams
  readonly sectionIndex: number
  readonly lanes: readonly Lane[]
  readonly layout: Layout
  readonly depth: number
}

const composeSection = ({ composer, params, sectionIndex, lanes, layout, depth }: ComposeSectionInput): Section => ({
  ...params,
  id: composer.newId(),
  cells: Object.fromEntries(
    lanes.flatMap((lane, trackIndex) => {
      const cell = composeCell({
        // A nested grid plays in the track's place: made of what the track plays, drums in Drums, keys in Keys.
        composer: { ...composer, pool: lane.candidates },
        kind: layout({ sectionIndex, trackIndex }),
        fragmentId: lane.fragments[sectionIndex] ?? lane.fragments[0],
        enclosing: { params, tracks: lanes.length, depth },
      })
      return cell === undefined ? [] : [[lane.track.id, cell]]
    }),
  ),
})

type ComposeCellInput = {
  readonly composer: Composer
  readonly kind: CellKind
  /** What the track plays in this section, if the cell is a loop. */
  readonly fragmentId: FragmentId
  readonly enclosing: Enclosing
}

/** The cell, or undefined for an empty one: a grid leaves empty cells out. */
const composeCell = ({ composer, kind, fragmentId, enclosing }: ComposeCellInput): Cell | undefined => {
  switch (kind) {
    case 'empty':
      return undefined
    case 'loop':
      return { type: 'loop', fragmentId }
    case 'nested':
      return { type: 'section', grid: composeNestedGrid({ composer, enclosing }) }
  }
}

/** The section a nested grid sits in, the tracks around it, and how deep it may still go. */
type Enclosing = { readonly params: Pick<SectionParams, 'bars'>; readonly tracks: number; readonly depth: number }

type ComposeNestedGridInput = { readonly composer: Composer; readonly enclosing: Enclosing }

/**
 * About half the tracks of the grid around it, and two sections that together
 * last as long as the cell, following its tempo and key: it plays there unchanged.
 */
const composeNestedGrid = ({ composer, enclosing: { params, tracks, depth } }: ComposeNestedGridInput): Grid =>
  composeGrid({
    composer,
    tracks: Math.min(3, Math.ceil(tracks / 2)),
    sections: nestedSections({ enclosing: params, count: 2 }),
    params: inheritedParams,
    depth: depth - 1,
  })

type NestedSectionsInput = { readonly enclosing: Pick<SectionParams, 'bars'>; readonly count: number }

/**
 * "A", "B", …: sections of equal bars following the tempo and key of the
 * section around them, as many as asked, or fewer when that one has fewer bars
 * to share: together they never outlast it.
 */
const nestedSections = ({ enclosing: { bars }, count }: NestedSectionsInput): readonly SectionParams[] => {
  const sections = Math.max(1, Math.min(count, bars))
  return Array.from({ length: sections }, (_, index) => ({
    name: String.fromCharCode(firstLetter + index),
    bars: Math.max(1, Math.floor(bars / sections)),
    ...inheritedParams,
  }))
}

const firstLetter = 'A'.charCodeAt(0)

// --- tracks and their fragments ----------------------------------------------------------------

/** A track, the fragments of its instrument, and the one it plays in each section. */
type Lane = {
  readonly track: Track
  readonly candidates: NonEmpty<Fragment>
  readonly fragments: NonEmpty<FragmentId>
}

type LanesInput = { readonly composer: Composer; readonly count: number; readonly sections: number }

/**
 * One instrument per track where the library knows it, so a track keeps a
 * colour of its own, the same for that instrument in every song; fragments of
 * unknown instrument share a group. With more
 * tracks than groups, groups repeat.
 */
const lanesOf = ({ composer, count, sections }: LanesInput): readonly Lane[] => {
  const groups = shuffled({ random: composer.random, items: instrumentGroupsOf(composer.pool) })
  const names = distinctNames(
    Array.from({ length: count }, (_, index) => groups[index % groups.length]?.name ?? `Track ${String(index + 1)}`),
  )
  const threads = threadsOfInstruments(names.map((_, index) => groups[index % groups.length]?.name))
  return names.map((name, index) => {
    const group = groups[index % groups.length] ?? { name, fragments: composer.pool }
    return {
      track: { id: composer.newId(), name, thread: threads[index] ?? index },
      candidates: group.fragments,
      fragments: fragmentsAlong({ composer, candidates: group.fragments, sections }),
    }
  })
}

type InstrumentGroup = { readonly name: string | undefined; readonly fragments: NonEmpty<Fragment> }

const instrumentGroupsOf = (pool: NonEmpty<Fragment>): readonly InstrumentGroup[] => {
  const instruments = [...new Set(pool.map(({ metadata }) => valueOf(metadata.instrument)?.toLowerCase()))]
  return instruments.flatMap((instrument) => {
    const [first, ...rest] = pool.filter(({ metadata }) => valueOf(metadata.instrument)?.toLowerCase() === instrument)
    return first === undefined ? [] : [{ name: instrument === undefined ? undefined : capitalized(instrument), fragments: [first, ...rest] }]
  })
}

type FragmentsAlongInput = {
  readonly composer: Composer
  readonly candidates: NonEmpty<Fragment>
  readonly sections: number
}

/** The fragment of a track in each section: at every new section it changes with the chance the variety gives. */
const fragmentsAlong = ({ composer, candidates, sections }: FragmentsAlongInput): NonEmpty<FragmentId> => {
  const { random, variety } = composer
  const first = pickOne({ random, items: candidates }).id
  const rest = Array.from({ length: sections - 1 }).reduce<readonly FragmentId[]>((picked) => {
    const current = picked.at(-1) ?? first
    const [other, ...others] = candidates.filter(({ id }) => id !== current)
    const changes = other !== undefined && chance({ random, probability: variety })
    return [...picked, changes ? pickOne({ random, items: [other, ...others] }).id : current]
  }, [])
  return [first, ...rest]
}

// --- which cells sound ---------------------------------------------------------------------------

type CellPosition = { readonly sectionIndex: number; readonly trackIndex: number }

type CellKind = 'empty' | 'loop' | 'nested'

/** What each cell of a grid holds. */
type Layout = (at: CellPosition) => CellKind

type LayoutInput = {
  readonly composer: Composer
  readonly tracks: number
  readonly sections: number
  /** Levels of nesting still allowed below this grid. */
  readonly depth: number
}

/**
 * As many sounding cells as the density says, at random, and at least one when
 * it is above zero. Where nesting is still allowed, about one sounding cell in
 * six holds a nested grid, and always at least one.
 */
const layoutOf = ({ composer, tracks, sections, depth }: LayoutInput): Layout => {
  const { random, density } = composer
  const all = Array.from({ length: sections }, (_, sectionIndex) =>
    Array.from({ length: tracks }, (_, trackIndex) => ({ sectionIndex, trackIndex })),
  ).flat()
  const sounding = shuffled({ random, items: all }).slice(0, soundingCount({ density, cells: all.length }))
  const nested = depth > 0 ? shuffled({ random, items: sounding }).slice(0, nestedCount(sounding.length)) : []
  return (at) => {
    if (includes({ cells: nested, at })) return 'nested'
    return includes({ cells: sounding, at }) ? 'loop' : 'empty'
  }
}

/** How many of the cells sound at this density. */
export const soundingCount = ({ density, cells }: { readonly density: number; readonly cells: number }): number =>
  density <= 0 ? 0 : Math.max(1, Math.round(density * cells))

const nestedCount = (sounding: number): number => Math.min(sounding, Math.max(1, Math.round(sounding / 6)))

const includes = ({ cells, at }: { readonly cells: readonly CellPosition[]; readonly at: CellPosition }): boolean =>
  cells.some(({ sectionIndex, trackIndex }) => sectionIndex === at.sectionIndex && trackIndex === at.trackIndex)

// --- the sections of the song --------------------------------------------------------------------

type SongSectionsInput = { readonly composer: Composer; readonly count: number }

/** Bars that vary from section to section; tempo and key, the song's. */
const songSections = ({ composer, count }: SongSectionsInput): readonly SectionParams[] =>
  sectionNames(count).map((name) => ({
    name,
    bars: pickOne({ random: composer.random, items: sectionBarChoices }),
    ...inheritedParams,
  }))

type SongKeyInput = { readonly composer: Composer; readonly filter: LibraryFilter }

/** The key of the filter, else the one most fragments declare. */
const songKey = ({ composer, filter }: SongKeyInput): KeyState =>
  filter.key === undefined ? commonestKey(composer.pool) : declaredKey(filter.key)

const sectionBarChoices = [4, 8, 8, 16] as const

const fallbackBpm = 120

/** The median of the tempos the fragments declare or estimate, in whole BPM; 120 when none is known. */
const songBpm = (pool: readonly Fragment[]): number => {
  const known = pool.flatMap(({ metadata }) => valueOf(metadata.bpm) ?? []).sort((a, b) => a - b)
  const middle = known[Math.floor(known.length / 2)]
  const bpm = middle === undefined ? fallbackBpm : Math.round(middle)
  return Math.min(sectionLimits.bpm.max, Math.max(sectionLimits.bpm.min, bpm))
}

/** The key most fragments declare, the first one met on a tie; unknown when none declares one. */
const commonestKey = (pool: readonly Fragment[]): KeyState => {
  const keys = pool.flatMap(({ metadata }) => valueOf(metadata.key) ?? [])
  const counted = keys.map((key) => ({ key, count: keys.filter((other) => keyName(other) === keyName(key)).length }))
  const commonest = counted.reduce<(typeof counted)[number] | undefined>(
    (best, each) => (best === undefined || each.count > best.count ? each : best),
    undefined,
  )
  return commonest === undefined ? unknownKey : declaredKey(commonest.key)
}

const middleNames = ['Verse', 'Chorus', 'Verse 2', 'Chorus 2', 'Bridge', 'Chorus 3']

/** "Intro … Outro" from three sections on; a shorter song is just its middle. */
const sectionNames = (count: number): readonly string[] =>
  count < 3 ? middleNames.slice(0, count) : ['Intro', ...middleNames.slice(0, count - 2), 'Outro']

// --- checks and summaries --------------------------------------------------------------------------

const complexityProblem = (complexity: Complexity): ComposeProblem | undefined => {
  const fields = Object.keys(complexityLimits) as (keyof typeof complexityLimits)[]
  const field = fields.find((name) => {
    const value = complexity[name]
    const { min, max } = complexityLimits[name]
    const whole = name === 'tracks' || name === 'sections'
    return !(Number.isFinite(value) && value >= min && value <= max && (!whole || Number.isInteger(value)))
  })
  return field === undefined ? undefined : { type: 'complexity_out_of_range', field, ...complexityLimits[field] }
}

type SupplyInput = { readonly fragments: number; readonly grid: Grid }

const supplyOf = ({ fragments, grid }: SupplyInput): FragmentSupply => {
  const loopCells = loopCellsIn(grid)
  return fragments < loopCells ? { type: 'repeated', fragments, loopCells } : { type: 'enough' }
}

/** The loop cells of a grid, nested grids included. */
export const loopCellsIn = (grid: Grid): number =>
  grid.sections
    .flatMap((section) => Object.values(section.cells))
    .reduce((count, cell) => count + (cell.type === 'loop' ? 1 : cell.type === 'section' ? loopCellsIn(cell.grid) : 0), 0)

type ComposerOfInput = { readonly pool: NonEmpty<Fragment>; readonly complexity: Complexity; readonly seed: Seed }

/** Ids count up from the seed: the same seed gives the same ids, and so the same grid. */
const composerOf = ({ pool, complexity, seed }: ComposerOfInput): Composer => {
  let made = 0
  return {
    pool,
    random: seededRandom(seed),
    newId: () => `c${seed.toString(36)}-${String(++made)}`,
    density: complexity.density,
    variety: complexity.variety,
  }
}

const distinctNames = (names: readonly string[]): readonly string[] =>
  names.map((name, index) => {
    const before = names.slice(0, index).filter((other) => other === name).length
    return before === 0 ? name : `${name} ${String(before + 1)}`
  })

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
