import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Conform, type Fragment } from './fragment.ts'
import { applyGridEdit, emptyGrid, inheritedParams, own, type Grid, type GridEdit, type SectionParams } from './grid.ts'
import { declaredKey, unknownKey, type KeyState } from './key.ts'
import { declaredIfAny, unknown, type Known } from './known.ts'
import { noLoopTweak, type LoopTweak } from './tweak.ts'
import {
  fitLoop,
  gainDbOf,
  keepsFormants,
  passesOf,
  planBars,
  planGrid,
  planSeconds,
  playsAnything,
  sectionsInScope,
  shiftOf as shiftOfFit,
  soundOf,
  strainsOf,
  timelineOf,
  type CellPlan,
  type GridPlan,
  type LoopFit,
  type SectionToFit,
} from './renderPlan.ts'

const aMinor = declaredKey({ tonic: 9, mode: 'minor' })
const cMinor = declaredKey({ tonic: 0, mode: 'minor' })

type FragmentInput = {
  readonly id: string
  readonly seconds: number
  readonly bpm?: Known<number>
  readonly key?: KeyState
  readonly instrument?: string
  readonly bars?: number
  readonly conform?: Conform
}

const by = 'file_name'

const fragment = ({ id, seconds, bpm = unknown, key = unknownKey, instrument, bars, conform = 'stretch' }: FragmentInput): Fragment => ({
  id,
  name: id,
  origin: { type: 'imported', fileName: `${id}.mp3` },
  audio: { id: `audio-${id}`, format: 'mp3', audibleSeconds: seconds },
  metadata: {
    ...unknownMetadata,
    bpm,
    key: declaredIfAny({ value: key.type === 'declared' ? key.key : undefined, by }),
    instrument: declaredIfAny({ value: instrument, by }),
    bars: declaredIfAny({ value: bars, by }),
    conform,
  },
  addedAt: '2026-12-13T10:00:00.000Z',
  tags: [],
})

const declared = (bpm: number): Known<number> => ({ type: 'declared', value: bpm, by })

const fourBarsAt90 = (4 * 4 * 60) / 90

const library = [
  fragment({ id: 'drums', seconds: fourBarsAt90, bpm: declared(90), key: aMinor }),
  fragment({ id: 'keys', seconds: 10, bpm: declared(90) }),
  fragment({ id: 'found', seconds: 10.67 }),
  fragment({ id: 'no-length', seconds: 0 }),
  fragment({ id: 'one-shot', seconds: 0.2 }),
  fragment({ id: 'hats', seconds: fourBarsAt90, bpm: declared(90), key: aMinor, instrument: 'hats' }),
]

const chorus: SectionParams = { name: 'Chorus', bars: 8, tempo: own({ bpm: 120 }), key: own(cMinor) }

// The chorus as it plays: what a loop in it is fitted to.
const chorusPlayed: SectionToFit = { bars: 8, tempo: { bpm: 120 }, key: cMinor }

const build = (edits: readonly GridEdit[]): Grid =>
  edits.reduce((grid, edit) => {
    const result = applyGridEdit({ grid, edit })
    if (result.type === 'failed') throw new Error(`${edit.type}: ${JSON.stringify(result.error)}`)
    return result.value
  }, emptyGrid)

const loopIn = (fragmentId: string, trackId: string, sectionId = 'chorus'): GridEdit => ({
  type: 'set_cell',
  path: [],
  sectionId,
  trackId,
  content: { type: 'loop', fragmentId },
})

const song = build([
  { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
  { type: 'add_track', path: [], track: { id: 'b', name: 'B' } },
  { type: 'add_section', path: [], sectionId: 'chorus', params: chorus },
  loopIn('drums', 'a'),
])

const cellOf = (plan: GridPlan, trackId: string): CellPlan | undefined =>
  plan[0]?.tracks.find((track) => track.trackId === trackId)?.cell

const fitOf = (plan: GridPlan, trackId: string): LoopFit | undefined => {
  const cell = cellOf(plan, trackId)
  return cell?.type === 'loop' ? cell.fit : undefined
}

describe('fitLoop', () => {
  it('stretches a 4-bar loop at 90 BPM to a section at 120 and repeats it for its 8 bars', () => {
    const fit = fitLoop({
      loop: { tempo: { type: 'declared', bpm: 90 }, key: aMinor, pitch: 'pitched', seconds: fourBarsAt90 },
      section: chorusPlayed,
    })
    expect(fit.rate).toBeCloseTo(4 / 3, 12)
    expect(fit.periodBars).toBe(4)
    expect(fit.periodSeconds).toBe(8)
    expect(fit.sourceSeconds).toBeCloseTo(fourBarsAt90, 12)
    expect(fit.repetitions).toEqual([
      { startSeconds: 0, seconds: 8 },
      { startSeconds: 8, seconds: 8 },
    ])
  })

  it('transposes A minor to C minor by the shortest shift, +3', () => {
    const fit = fitLoop({ loop: { tempo: { type: 'declared', bpm: 90 }, key: aMinor, pitch: 'pitched', seconds: fourBarsAt90 }, section: chorusPlayed })
    expect(fit.transposition).toEqual({ type: 'transpose', semitones: 3 })
  })

  it('leaves a loop of unknown key as it is, and says why', () => {
    const fit = fitLoop({ loop: { tempo: { type: 'declared', bpm: 90 }, key: unknownKey, pitch: 'pitched', seconds: 4 }, section: chorusPlayed })
    expect(fit.transposition).toEqual({ type: 'keep_original', reason: 'loop_key_unknown' })
  })

  it('cuts the last repetition with the section', () => {
    const fit = fitLoop({
      loop: { tempo: { type: 'declared', bpm: 120 }, key: unknownKey, pitch: 'pitched', seconds: 8 },
      section: { ...chorusPlayed, bars: 6 },
    })
    expect(fit.rate).toBe(1)
    expect(fit.repetitions).toEqual([
      { startSeconds: 0, seconds: 8 },
      { startSeconds: 8, seconds: 4 },
    ])
  })

  it('keeps the declared tempo of a loop cut a little long, and cuts what overruns its bars', () => {
    // An MP3 of 4 bars at 90 BPM with 30 ms more at the end.
    const fit = fitLoop({
      loop: { tempo: { type: 'declared', bpm: 90 }, key: unknownKey, pitch: 'pitched', seconds: fourBarsAt90 + 0.03 },
      section: chorusPlayed,
    })
    expect(fit.rate).toBeCloseTo(4 / 3, 12)
    expect(fit.periodBars).toBe(4)
    expect(fit.sourceSeconds).toBeCloseTo(fourBarsAt90, 12)
  })

  it('leaves silence after a loop that falls short of its bars', () => {
    // 10 s at 90 BPM are 3.75 bars: it restarts every 4.
    const fit = fitLoop({ loop: { tempo: { type: 'declared', bpm: 90 }, key: unknownKey, pitch: 'pitched', seconds: 10 }, section: chorusPlayed })
    expect(fit.periodBars).toBe(4)
    expect(fit.sourceSeconds).toBe(10)
    expect(fit.sourceSeconds / fit.rate).toBeLessThan(fit.periodSeconds)
  })

  it('repeats a loop shorter than a bar every bar', () => {
    const fit = fitLoop({ loop: { tempo: { type: 'declared', bpm: 120 }, key: unknownKey, pitch: 'pitched', seconds: 0.5 }, section: chorusPlayed })
    expect(fit.periodBars).toBe(1)
    expect(fit.repetitions).toHaveLength(8)
  })
})

describe('planGrid', () => {
  it('plans every track of every section: loops, and silence for empty cells', () => {
    const plan = planGrid({ grid: song, library })
    expect(plan).toHaveLength(1)
    expect(plan[0]).toMatchObject({ sectionId: 'chorus', name: 'Chorus', bars: 8, seconds: 16 })
    expect(cellOf(plan, 'a')).toMatchObject({
      type: 'loop',
      source: { type: 'fragment', fragmentId: 'drums', audioId: 'audio-drums', name: 'drums' },
      fit: { tempo: { type: 'declared', bpm: 90 }, transposition: { type: 'transpose', semitones: 3 } },
    })
    expect(cellOf(plan, 'b')).toEqual({ type: 'silent' })
  })

  it('estimates an undeclared tempo from the length, read at the section tempo', () => {
    // 10.67 s at 120 BPM read as 5.3 bars: 4 bars at 90 BPM.
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), loopIn('found', 'b')]), library }), 'b')
    expect(fit?.tempo).toMatchObject({ type: 'estimated_from_duration', bars: 4 })
    expect(fit?.tempo.bpm).toBeCloseTo(89.97, 2)
    expect(fit?.periodBars).toBe(4)
    expect(fit?.sourceSeconds).toBeCloseTo(10.67, 12)
  })

  it('names why a cell cannot play: no tempo to read, or a fragment that is gone', () => {
    const plan = planGrid({ grid: build([...editsOf(song), loopIn('no-length', 'a'), loopIn('ghost', 'b')]), library })
    expect(cellOf(plan, 'a')).toEqual({ type: 'unplayable', reason: { type: 'tempo_unknown' } })
    expect(cellOf(plan, 'b')).toEqual({ type: 'unplayable', reason: { type: 'fragment_missing', fragmentId: 'ghost' } })
  })

  it('plays no one-shot at a made-up tempo: its length is no loop', () => {
    const plan = planGrid({ grid: build([...editsOf(song), loopIn('one-shot', 'b')]), library })
    expect(cellOf(plan, 'b')).toEqual({ type: 'unplayable', reason: { type: 'not_a_loop', seconds: 0.2 } })
  })

  it('never transposes drums and percussion, even with a key declared', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), loopIn('hats', 'b')]), library }), 'b')
    expect(fit?.transposition).toEqual({ type: 'keep_original', reason: 'unpitched' })
  })
})

describe('a loop a little off its declared bars', () => {
  // Declared 4 bars at 90 BPM, cut 5 % long: the file of a loop a little slower than it says.
  const long = fourBarsAt90 * 1.05
  const verse: SectionParams = { name: 'Verse', bars: 8, tempo: own({ bpm: 90 }), key: own(unknownKey) }
  const planOf = (conform: Conform): CellPlan | undefined => {
    const loop = fragment({ id: 'long', seconds: long, bpm: declared(90), bars: 4, conform })
    const grid = build([
      { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
      { type: 'add_section', path: [], sectionId: 'verse', params: verse },
      loopIn('long', 'a', 'verse'),
    ])
    return cellOf(planGrid({ grid, library: [loop] }), 'a')
  }

  it('is stretched to last its bars, in the pass that fits it to the section: all of it plays, with no silence after', () => {
    const cell = planOf('stretch')
    expect(cell).toMatchObject({ type: 'loop', timing: { type: 'conformed', bars: 4, conform: 'stretch' } })
    const fit = cell?.type === 'loop' ? cell.fit : undefined
    expect(fit?.tempo.bpm).toBeCloseTo(90 / 1.05, 10)
    expect(fit?.rate).toBeCloseTo(1.05, 10)
    expect(fit?.periodBars).toBe(4)
    expect(fit?.sourceSeconds).toBeCloseTo(long, 10)
    expect((fit?.sourceSeconds ?? 0) / (fit?.rate ?? 1)).toBeCloseTo(fit?.periodSeconds ?? 0, 10)
  })

  it('is played as cut when kept: from its declared tempo, its tail cut off at its bars', () => {
    const cell = planOf('keep')
    expect(cell).toMatchObject({ type: 'loop', timing: { type: 'conformed', conform: 'keep' } })
    const fit = cell?.type === 'loop' ? cell.fit : undefined
    expect(fit?.tempo).toEqual({ type: 'declared', bpm: 90 })
    expect(fit?.rate).toBe(1)
    expect(fit?.periodBars).toBe(4)
    expect(fit?.sourceSeconds).toBeCloseTo(fourBarsAt90, 10)
  })

  it('sounds different stretched and kept, and the same as before when kept', () => {
    const asCut = fragment({ id: 'long', seconds: long, bpm: declared(90) })
    const grid = build([
      { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
      { type: 'add_section', path: [], sectionId: 'verse', params: verse },
      loopIn('long', 'a', 'verse'),
    ])
    const before = planGrid({ grid, library: [asCut] })[0]?.tracks[0]?.cell
    const kept = planOf('keep')
    expect(kept?.type === 'loop' && before?.type === 'loop' && kept.fit).toEqual(before?.type === 'loop' && before.fit)
    expect(planOf('stretch')).not.toEqual(kept)
  })
})

// The edits that rebuild the song above, to extend it.
const editsOf = (grid: Grid): readonly GridEdit[] => [
  ...grid.tracks.map((track): GridEdit => ({ type: 'add_track', path: [], track })),
  ...grid.sections.map(
    ({ id, name, bars, tempo, key }): GridEdit => ({ type: 'add_section', path: [], sectionId: id, params: { name, bars, tempo, key } }),
  ),
  ...grid.sections.flatMap((section) =>
    Object.entries(section.cells).flatMap(([trackId, cell]): readonly GridEdit[] =>
      cell.type === 'loop' ? [loopIn(cell.fragmentId, trackId, section.id)] : [],
    ),
  ),
]

describe('nested sections', () => {
  const into = [{ sectionId: 'chorus', trackId: 'b' }] as const
  const fill: SectionParams = { name: 'Fill', bars: 2, tempo: own({ bpm: 90 }), key: own(aMinor) }
  const nest: readonly GridEdit[] = [
    ...editsOf(song),
    { type: 'set_cell', path: [], sectionId: 'chorus', trackId: 'b', content: { type: 'section' } },
    { type: 'add_track', path: into, track: { id: 'inner', name: 'Inner' } },
  ]

  it('fits a nested grid like one loop: as long as its sections, at their tempo and key', () => {
    const grid = build([
      ...nest,
      { type: 'add_section', path: into, sectionId: 'fill-1', params: fill },
      { type: 'add_section', path: into, sectionId: 'fill-2', params: { ...fill, name: 'Fill 2' } },
      { type: 'set_cell', path: into, sectionId: 'fill-1', trackId: 'inner', content: { type: 'loop', fragmentId: 'keys' } },
    ])
    const cell = cellOf(planGrid({ grid, library }), 'b')
    expect(cell).toMatchObject({
      type: 'loop',
      source: { type: 'nested', sections: [{ sectionId: 'fill-1' }, { sectionId: 'fill-2' }] },
      fit: { periodBars: 4, periodSeconds: 8, transposition: { type: 'transpose', semitones: 3 } },
    })
    const fit = cell?.type === 'loop' ? cell.fit : undefined
    expect(fit?.tempo.bpm).toBeCloseTo(90, 9)
    expect(fit?.rate).toBeCloseTo(4 / 3, 9)
    expect(fit?.repetitions).toHaveLength(2)
  })

  it('plays a nested grid untouched when it has the tempo and key of its section', () => {
    const grid = build([
      ...nest,
      { type: 'add_section', path: into, sectionId: 'same', params: { ...chorus, bars: 2 } },
      { type: 'set_cell', path: into, sectionId: 'same', trackId: 'inner', content: { type: 'loop', fragmentId: 'keys' } },
    ])
    const fit = fitOf(planGrid({ grid, library }), 'b')
    expect(fit?.rate).toBe(1)
    expect(fit?.transposition).toEqual({ type: 'transpose', semitones: 0 })
    expect(fit?.repetitions).toHaveLength(4)
  })

  it('does not transpose a nested grid whose sections are in different keys', () => {
    const grid = build([
      ...nest,
      { type: 'add_section', path: into, sectionId: 'fill-1', params: fill },
      { type: 'add_section', path: into, sectionId: 'fill-2', params: { ...fill, key: own(cMinor) } },
      { type: 'set_cell', path: into, sectionId: 'fill-1', trackId: 'inner', content: { type: 'loop', fragmentId: 'keys' } },
    ])
    expect(fitOf(planGrid({ grid, library }), 'b')?.transposition).toEqual({
      type: 'keep_original',
      reason: 'loop_key_unknown',
    })
  })

  it('names a nested grid with nothing to play', () => {
    const withoutLoops = build([...nest, { type: 'add_section', path: into, sectionId: 'fill-1', params: fill }])
    const empty = { type: 'unplayable', reason: { type: 'nested_empty' } }
    expect(cellOf(planGrid({ grid: build(nest), library }), 'b')).toEqual(empty)
    expect(cellOf(planGrid({ grid: withoutLoops, library }), 'b')).toEqual(empty)
  })
})

describe('what is played, and when', () => {
  const grid = build([
    ...editsOf(song),
    { type: 'add_section', path: [], sectionId: 'outro', params: { ...chorus, name: 'Outro', bars: 4, tempo: own({ bpm: 90 }) } },
  ])
  const plan = planGrid({ grid, library })

  it('lines the sections up one after the other', () => {
    expect(timelineOf(plan)).toEqual([
      { sectionId: 'chorus', pass: 0, passes: 1, startSeconds: 0, seconds: 16 },
      { sectionId: 'outro', pass: 0, passes: 1, startSeconds: 16, seconds: fourBarsAt90 },
    ])
    expect(planSeconds(plan)).toBeCloseTo(16 + fourBarsAt90, 12)
  })

  it('plays the whole song or one section', () => {
    expect(sectionsInScope({ plan, scope: { type: 'song' } })).toBe(plan)
    expect(sectionsInScope({ plan, scope: { type: 'section', sectionId: 'outro' } }).map(({ name }) => name)).toEqual(['Outro'])
  })

  it('knows when there is nothing to hear', () => {
    expect(playsAnything(plan)).toBe(true)
    expect(playsAnything(sectionsInScope({ plan, scope: { type: 'section', sectionId: 'outro' } }))).toBe(false)
  })
})

describe('soundOf', () => {
  const grid = (name: string, bpm: number): Grid => ({
    tracks: [{ id: 't', name: 'T' }],
    sections: [{ id: 's', name, bars: 4, tempo: own({ bpm }), key: own(unknownKey), cells: { t: { type: 'loop', fragmentId: 'drums' } } }],
    params: inheritedParams,
  })

  it('is the same for plans that differ in names only', () => {
    expect(soundOf(planGrid({ grid: grid('Verse', 90), library }))).toBe(soundOf(planGrid({ grid: grid('Chorus', 90), library })))
  })

  it('differs when what is heard does', () => {
    expect(soundOf(planGrid({ grid: grid('Verse', 90), library }))).not.toBe(soundOf(planGrid({ grid: grid('Verse', 100), library })))
  })
})

describe('a section that repeats', () => {
  const verse: SectionParams = { name: 'Verse', bars: 4, tempo: own({ bpm: 120 }), key: own(cMinor) }
  const repeated = build([
    { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
    { type: 'add_section', path: [], sectionId: 'verse', params: verse },
    { type: 'add_section', path: [], sectionId: 'chorus', params: chorus },
    { type: 'set_section_repeat', path: [], sectionId: 'verse', repeat: 3 },
    loopIn('drums', 'a', 'verse'),
    loopIn('drums', 'a'),
  ])
  const plan = planGrid({ grid: repeated, library })

  it('is planned once, as one pass, with how many times it plays', () => {
    expect(plan.map(({ sectionId, bars, seconds, repeat }) => ({ sectionId, bars, seconds, repeat }))).toEqual([
      { sectionId: 'verse', bars: 4, seconds: 8, repeat: 3 },
      { sectionId: 'chorus', bars: 8, seconds: 16, repeat: 1 },
    ])
    // The loop is fitted to one pass: the cell shows it once, however many times the section plays.
    expect(fitOf(plan, 'a')?.repetitions).toEqual([{ startSeconds: 0, seconds: 8 }])
  })

  it('counts every pass in the length of the song', () => {
    expect(planSeconds(plan)).toBe(3 * 8 + 16)
    expect(planBars(plan)).toBe(3 * 4 + 8)
  })

  it('is heard as many passes in a row, each one a place in the timeline', () => {
    expect(passesOf(plan).map(({ section, pass }) => `${section.sectionId} ${String(pass)}`)).toEqual([
      'verse 0',
      'verse 1',
      'verse 2',
      'chorus 0',
    ])
    expect(timelineOf(plan)).toEqual([
      { sectionId: 'verse', pass: 0, passes: 3, startSeconds: 0, seconds: 8 },
      { sectionId: 'verse', pass: 1, passes: 3, startSeconds: 8, seconds: 8 },
      { sectionId: 'verse', pass: 2, passes: 3, startSeconds: 16, seconds: 8 },
      { sectionId: 'chorus', pass: 0, passes: 1, startSeconds: 24, seconds: 16 },
    ])
  })

  it('plays one pass when the section is played or exported on its own', () => {
    const alone = sectionsInScope({ plan, scope: { type: 'section', sectionId: 'verse' } })
    expect(alone.map(({ sectionId, repeat }) => ({ sectionId, repeat }))).toEqual([{ sectionId: 'verse', repeat: 1 }])
    expect(planSeconds(alone)).toBe(8)
    expect(sectionsInScope({ plan, scope: { type: 'song' } })).toBe(plan)
  })

  it('sounds different from the same song played once', () => {
    const once = plan.map((section) => ({ ...section, repeat: 1 }))
    expect(soundOf(plan)).not.toBe(soundOf(once))
  })

  it('makes a nested grid as long as all its passes: more bars at the same tempo', () => {
    const nesting = build([
      { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
      { type: 'add_section', path: [], sectionId: 'out', params: { ...chorus, bars: 16 } },
      { type: 'set_cell', path: [], sectionId: 'out', trackId: 'a', content: { type: 'section' } },
      { type: 'add_track', path: [{ sectionId: 'out', trackId: 'a' }], track: { id: 'in', name: 'In' } },
      { type: 'add_section', path: [{ sectionId: 'out', trackId: 'a' }], sectionId: 'riff', params: { ...chorus, bars: 2 } },
      { type: 'set_section_repeat', path: [{ sectionId: 'out', trackId: 'a' }], sectionId: 'riff', repeat: 4 },
      {
        type: 'set_cell',
        path: [{ sectionId: 'out', trackId: 'a' }],
        sectionId: 'riff',
        trackId: 'in',
        content: { type: 'loop', fragmentId: 'drums' },
      },
    ])
    const fit = fitOf(planGrid({ grid: nesting, library }), 'a')
    // Four passes of 2 bars at 120: an 8-bar loop at its own tempo, twice in the 16 bars around it.
    expect(fit?.periodBars).toBe(8)
    expect(fit?.rate).toBeCloseTo(1)
    expect(fit?.repetitions).toHaveLength(2)
  })
})

describe('the song’s tempo and key, inherited', () => {
  const songIn = (key: KeyState, bpm = 120): readonly GridEdit[] => [
    { type: 'set_grid_params', path: [], params: { tempo: own({ bpm }), key: own(key) } },
    { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
    { type: 'add_track', path: [], track: { id: 'h', name: 'Hats' } },
    { type: 'add_section', path: [], sectionId: 'follows', params: { name: 'Follows', bars: 4, ...inheritedParams } },
    { type: 'add_section', path: [], sectionId: 'own', params: { name: 'Own', bars: 4, tempo: inheritedParams.tempo, key: own(aMinor) } },
    loopIn('drums', 'a', 'follows'),
    loopIn('drums', 'a', 'own'),
    loopIn('hats', 'h', 'follows'),
  ]
  const shiftOf = (plan: GridPlan, sectionIndex: number, trackId: string) => {
    const cell = plan[sectionIndex]?.tracks.find((track) => track.trackId === trackId)?.cell
    return cell?.type === 'loop' ? cell.fit.transposition : undefined
  }

  it('transposes the sections that follow the song, and not one with a key of its own', () => {
    const inC = planGrid({ grid: build(songIn(cMinor)), library })
    const inE = planGrid({ grid: build(songIn(declaredKey({ tonic: 4, mode: 'minor' }))), library })
    expect([shiftOf(inC, 0, 'a'), shiftOf(inE, 0, 'a')]).toEqual([
      { type: 'transpose', semitones: 3 },
      { type: 'transpose', semitones: -5 },
    ])
    expect([shiftOf(inC, 1, 'a'), shiftOf(inE, 1, 'a')]).toEqual([
      { type: 'transpose', semitones: 0 },
      { type: 'transpose', semitones: 0 },
    ])
    // The drums have no notes to move, whatever the key.
    expect(shiftOf(inE, 0, 'h')).toEqual({ type: 'keep_original', reason: 'unpitched' })
    expect(soundOf(inC.slice(1))).toBe(soundOf(inE.slice(1)))
  })

  it('plays every section that follows the song at its tempo', () => {
    const plan = planGrid({ grid: build(songIn(cMinor, 90)), library })
    expect(plan.map(({ seconds }) => seconds)).toEqual([fourBarsAt90, fourBarsAt90])
  })

  it('plans a nested grid in view within the section that holds it', () => {
    const nested = build([
      { type: 'add_track', path: [], track: { id: 'a', name: 'A' } },
      { type: 'add_section', path: [], sectionId: 'inner', params: { name: 'Inner', bars: 4, ...inheritedParams } },
      loopIn('drums', 'a', 'inner'),
    ])
    const plan = planGrid({ grid: nested, within: { tempo: { bpm: 90 }, key: cMinor }, library })
    expect(plan[0]?.seconds).toBeCloseTo(fourBarsAt90, 12)
    expect(shiftOf(plan, 0, 'a')).toEqual({ type: 'transpose', semitones: 3 })
  })

  it('fits a nested grid that follows its section, in that section’s key, untouched', () => {
    const into = [{ sectionId: 'follows', trackId: 'a' }] as const
    const grid = build([
      ...songIn(cMinor),
      { type: 'set_cell', path: [], sectionId: 'follows', trackId: 'a', content: { type: 'section' } },
      { type: 'add_track', path: into, track: { id: 'in', name: 'In' } },
      { type: 'add_section', path: into, sectionId: 'x', params: { name: 'X', bars: 4, ...inheritedParams } },
      { type: 'set_cell', path: into, sectionId: 'x', trackId: 'in', content: { type: 'loop', fragmentId: 'drums' } },
    ])
    const cell = planGrid({ grid, library })[0]?.tracks.find((track) => track.trackId === 'a')?.cell
    expect(cell).toMatchObject({ type: 'loop', fit: { rate: 1, transposition: { type: 'transpose', semitones: 0 } } })
    const inner = cell?.type === 'loop' && cell.source.type === 'nested' ? cell.source.sections : []
    expect(shiftOf(inner, 0, 'in')).toEqual({ type: 'transpose', semitones: 3 })
  })
})

describe('strainsOf', () => {
  const fitAt = (rate: number, semitones: number): LoopFit => ({
    tempo: { type: 'declared', bpm: 90 },
    rate,
    transposition: { type: 'transpose', semitones },
    periodBars: 4,
    periodSeconds: 8,
    sourceSeconds: 8,
    repetitions: [],
  })

  it('says nothing within ×0.75 to ×1.33 and five semitones either way', () => {
    expect(strainsOf(fitAt(120 / 90, 5))).toEqual([])
    expect(strainsOf(fitAt(90 / 120, -5))).toEqual([])
  })

  it('says when a loop is stretched or moved further', () => {
    expect(strainsOf(fitAt(1.4, 0))).toEqual(['stretched_far'])
    expect(strainsOf(fitAt(0.7, -6))).toEqual(['stretched_far', 'shifted_far'])
    expect(strainsOf({ ...fitAt(1, 0), transposition: { type: 'keep_original', reason: 'unpitched' } })).toEqual([])
  })
})

describe('a cell played its own way', () => {
  const tweakOf = (tweak: Partial<LoopTweak>): LoopTweak => ({ ...noLoopTweak, ...tweak })
  const tweaked = (tweak: Partial<LoopTweak>, trackId = 'a'): GridEdit => ({
    type: 'set_cell_tweak',
    path: [],
    sectionId: 'chorus',
    trackId,
    tweak: tweakOf(tweak),
  })
  const twoDrums = build([...editsOf(song), loopIn('drums', 'b')])

  it('moves only its own cell by the semitones it adds, on top of the move to the key', () => {
    const plan = planGrid({ grid: build([...editsOf(twoDrums), tweaked({ semitones: 2 })]), library })
    expect(fitOf(plan, 'a')).toMatchObject({ transposition: { type: 'transpose', semitones: 3 }, performance: { semitones: 2 } })
    expect(totalShift(fitOf(plan, 'a'))).toBe(5)
    expect(fitOf(plan, 'b')).toEqual(fitOf(planGrid({ grid: twoDrums, library }), 'b'))
  })

  it('keeps a loop in its own key, and still adds the semitones', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ pitch: 'keep', semitones: -1 })]), library }), 'a')
    expect(fit?.transposition).toEqual({ type: 'keep_original', reason: 'kept_by_cell' })
    expect(totalShift(fit)).toBe(-1)
  })

  it('plays at half time: half as fast, over twice the bars', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ time: 'half' })]), library }), 'a')
    expect(fit?.rate).toBeCloseTo(2 / 3, 12)
    expect(fit?.periodBars).toBe(8)
    expect(fit?.periodSeconds).toBe(16)
    expect(fit?.sourceSeconds).toBeCloseTo(fourBarsAt90, 12)
    expect(fit?.repetitions).toEqual([{ startSeconds: 0, seconds: 16 }])
  })

  it('plays at double time: twice as fast, over half the bars', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ time: 'double' })]), library }), 'a')
    expect(fit?.rate).toBeCloseTo(8 / 3, 12)
    expect(fit?.periodBars).toBe(2)
    expect(fit?.repetitions).toHaveLength(4)
  })

  it('adds the gain of its clip to its own, and keeps the clip’s formants', () => {
    const clipped = library.map((each) => (each.id === 'drums' ? { ...each, tweak: { gainDb: -3, formants: true } } : each))
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ gainDb: 2 })]), library: clipped }), 'a')
    expect(fit?.performance).toEqual({ semitones: 0, gainDb: -1, formants: true })
    expect(gainDbOf(fit ?? fitAt1)).toBe(-1)
    expect(keepsFormants(fit ?? fitAt1)).toBe(true)
  })

  it('tweaks a nested section as one loop', () => {
    const into = [{ sectionId: 'chorus', trackId: 'b' }] as const
    const grid = build([
      ...editsOf(song),
      { type: 'set_cell', path: [], sectionId: 'chorus', trackId: 'b', content: { type: 'section' } },
      { type: 'add_track', path: into, track: { id: 'inner', name: 'Inner' } },
      { type: 'add_section', path: into, sectionId: 'in', params: { ...chorus, bars: 2 } },
      { type: 'set_cell', path: into, sectionId: 'in', trackId: 'inner', content: { type: 'loop', fragmentId: 'keys' } },
      tweaked({ time: 'half', semitones: 12 }, 'b'),
      // Edited inside, the cell keeps how it plays its grid.
      { type: 'rename_track', path: into, trackId: 'inner', name: 'Keys' },
    ])
    const fit = fitOf(planGrid({ grid, library }), 'b')
    expect(fit).toMatchObject({ rate: 0.5, periodBars: 4, performance: { semitones: 12 } })
  })

  it('says a cell is moved too far when its semitones take it past five', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ semitones: 3 })]), library }), 'a')
    expect(strainsOf(fit ?? fitAt1)).toEqual(['shifted_far'])
    const back = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ semitones: -3 })]), library }), 'a')
    expect(strainsOf(back ?? fitAt1)).toEqual([])
  })

  it('says half time stretches a loop further than it sounds like itself', () => {
    const fit = fitOf(planGrid({ grid: build([...editsOf(song), tweaked({ time: 'half' })]), library }), 'a')
    expect(strainsOf(fit ?? fitAt1)).toEqual(['stretched_far'])
  })

  it('sounds as before with no tweak at all', () => {
    const plain = planGrid({ grid: song, library })
    expect(soundOf(planGrid({ grid: build([...editsOf(song), tweaked({})]), library }))).toBe(soundOf(plain))
    expect(fitOf(plain, 'a')).not.toHaveProperty('performance')
  })
})

const fitAt1: LoopFit = {
  tempo: { type: 'declared', bpm: 90 },
  rate: 1,
  transposition: { type: 'transpose', semitones: 0 },
  periodBars: 4,
  periodSeconds: 8,
  sourceSeconds: 8,
  repetitions: [],
}

const totalShift = (fit: LoopFit | undefined): number | undefined => (fit === undefined ? undefined : shiftOfFit(fit))
