import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment } from './fragment.ts'
import { inherited, inheritedParams, own, type Grid, type GridWithinInput, type Section } from './grid.ts'
import { declaredKey, unknownKey } from './key.ts'
import { declaredIfAny } from './known.ts'
import {
  estimateRenderCredits,
  maxTransitions,
  planSongRender,
  renderLimits,
  renderedSongMetadataOf,
  songPartsOf,
  type RenderChunk,
  type SongPart,
} from './songRender.ts'

const aMinor = declaredKey({ tonic: 9, mode: 'minor' })
const cMajor = declaredKey({ tonic: 0, mode: 'major' })
const dMinor = declaredKey({ tonic: 2, mode: 'minor' })

const part = (over: Partial<SongPart> = {}): SongPart => ({
  name: 'Verse',
  seconds: 8,
  bpm: 120,
  key: aMinor,
  genre: 'house',
  ...over,
})

const planOf = (parts: readonly SongPart[]) => {
  const plan = planSongRender(parts)
  if (plan.type === 'failed') throw new Error(`no plan: ${plan.error.type}`)
  return plan.value
}

const transitionsOf = (chunks: readonly RenderChunk[]) =>
  chunks.flatMap((chunk) => (chunk.type === 'transition' ? [chunk] : []))

describe('planSongRender', () => {
  it('keeps the inside of two sections and bridges their joint with a 3 s transition', () => {
    const plan = planOf([part({ name: 'Verse' }), part({ name: 'Chorus' })])
    expect(plan.chunks.map(({ type, startMs, endMs }) => [type, startMs, endMs])).toEqual([
      ['kept', 0, 6_500],
      ['transition', 6_500, 9_500],
      ['kept', 9_500, 16_000],
    ])
    expect(plan.transitions).toBe(1)
    expect(plan.leftJoints).toEqual([])
  })

  it('covers the song end to end, in whole milliseconds, whatever the tempos', () => {
    const plan = planOf([part({ seconds: 7.111 }), part({ seconds: 9.3337, bpm: 97 }), part({ seconds: 5.5 })])
    expect(plan.chunks[0]?.startMs).toBe(0)
    expect(plan.chunks.at(-1)?.endMs).toBe(plan.totalMs)
    plan.chunks.slice(1).forEach((chunk, index) => {
      expect(chunk.startMs).toBe(plan.chunks[index]?.endMs)
    })
    plan.chunks.forEach(({ startMs, endMs }) => {
      expect(Number.isInteger(startMs) && Number.isInteger(endMs)).toBe(true)
    })
    transitionsOf(plan.chunks).forEach(({ startMs, endMs }) => {
      expect(endMs - startMs).toBe(renderLimits.transitionMs)
    })
  })

  it('never ends past the mix: the total is rounded down', () => {
    expect(planOf([part({ seconds: 4.0009 }), part({ seconds: 4 })]).totalMs).toBe(8_000)
  })

  it('writes the transition from the genre, tempo and key of the two sections', () => {
    const [transition] = transitionsOf(
      planOf([part({ name: 'Verse' }), part({ name: 'Drop', bpm: 100, key: cMajor, genre: 'lo-fi' })]).chunks,
    )
    expect(transition?.styles).toEqual([
      'smooth transition',
      'drum fill',
      'instrumental',
      'house',
      'lo-fi',
      'from 120 bpm to 100 bpm',
      'key of C major',
    ])
    expect(transition?.avoid).toContain('vocals')
    expect(transition?.text).toBe('[Transition from Verse to Drop]\n{instrumental break, drum fill}')
  })

  it('says the tempo once when it stays, names a modulation when the key moves, and leaves out what is unknown', () => {
    const [same, moved, unknown] = transitionsOf(
      planOf([
        part(),
        part(),
        part({ key: dMinor }),
        part({ key: unknownKey, genre: undefined }),
      ]).chunks,
    )
    expect(same?.styles).toEqual(['smooth transition', 'drum fill', 'instrumental', 'house', '120 bpm', 'key of A minor'])
    expect(moved?.styles).toContain('modulation from A minor to D minor')
    expect(unknown?.styles).toEqual(['smooth transition', 'drum fill', 'instrumental', 'house', '120 bpm', 'key of D minor'])
  })

  it('keeps brackets and braces of a section name out of the tag', () => {
    const [transition] = transitionsOf(planOf([part({ name: 'A] {sing}' }), part({ name: '' })]).chunks)
    expect(transition?.text.split('\n')[0]).toBe('[Transition from A sing to section]')
  })

  it('leaves a joint as it is when a transition would run into the next one', () => {
    // The middle section lasts 2 s: one transition fits around it, not two.
    const plan = planOf([part(), part({ name: 'Break', seconds: 2 }), part({ name: 'Chorus' })])
    expect(plan.transitions).toBe(1)
    expect(plan.leftJoints).toEqual([{ atMs: 10_000, before: 'Break', after: 'Chorus', reason: 'no_room' }])
  })

  it('gives the transition to the joint where the music changes most', () => {
    const plan = planOf([part(), part({ name: 'Break', seconds: 2 }), part({ name: 'Chorus', bpm: 140, key: cMajor })])
    expect(transitionsOf(plan.chunks).map(({ startMs }) => startMs)).toEqual([8_500])
    expect(plan.leftJoints.map(({ atMs }) => atMs)).toEqual([8_000])
  })

  it('stays within 30 chunks: past 14 transitions the calmest joints are left, and said', () => {
    const parts = Array.from({ length: 20 }, (_, index) =>
      part({ name: `S${String(index)}`, bpm: index >= 15 ? 100 + index : 120 }),
    )
    const plan = planOf(parts)
    expect(plan.chunks.length).toBeLessThanOrEqual(renderLimits.maxChunks)
    expect(plan.transitions).toBe(maxTransitions)
    expect(plan.leftJoints).toHaveLength(19 - maxTransitions)
    expect(plan.leftJoints.every(({ reason }) => reason === 'over_limit')).toBe(true)
    // The five joints where the tempo changes are all bridged.
    const bridgedAt = transitionsOf(plan.chunks).map(({ startMs }) => startMs + 1_500)
    expect([120_000, 128_000, 136_000, 144_000, 152_000].every((at) => bridgedAt.includes(at))).toBe(true)
    // What is left is a longer stretch of the mix, not a hole.
    plan.chunks.slice(1).forEach((chunk, index) => {
      expect(chunk.startMs).toBe(plan.chunks[index]?.endMs)
    })
  })

  it('names why there is nothing to render', () => {
    expect(planSongRender([part()])).toEqual({ type: 'failed', error: { type: 'no_joints' } })
    expect(planSongRender([])).toEqual({ type: 'failed', error: { type: 'no_joints' } })
    expect(planSongRender([part({ seconds: 1 }), part({ seconds: 1 })])).toEqual({
      type: 'failed',
      error: { type: 'no_room_for_transitions', transitionSeconds: 3 },
    })
    expect(planSongRender([part({ seconds: 400 }), part({ seconds: 400 })])).toEqual({
      type: 'failed',
      error: { type: 'song_too_long', maxSeconds: 600 },
    })
  })
})

describe('songPartsOf', () => {
  const fragment = (id: string, genre: string | undefined): Fragment => ({
    id,
    name: id,
    origin: { type: 'demo' },
    audio: { id, format: 'wav', audibleSeconds: 2 },
    metadata: { ...unknownMetadata, genre: declaredIfAny({ value: genre, by: 'demo' }) },
    addedAt: '2026-12-13T10:00:00.000Z',
    tags: [],
  })
  const library = [fragment('a', 'house'), fragment('b', 'house'), fragment('c', 'lo-fi'), fragment('d', undefined)]
  const section = (over: Partial<Section>): Section => ({
    id: 's',
    name: 'Verse',
    bars: 4,
    tempo: own({ bpm: 120 }),
    key: own(aMinor),
    cells: {},
    ...over,
  })
  const tracks = [
    { id: 't1', name: 'Drums' },
    { id: 't2', name: 'Bass' },
    { id: 't3', name: 'Keys' },
  ]

  it('makes one part of a section and all its passes, with the genre most of its loops declare', () => {
    const grid: Grid = {
      tracks,
      sections: [
        section({
          id: 's1',
          repeat: 3,
          cells: {
            t1: { type: 'loop', fragmentId: 'c' },
            t2: { type: 'loop', fragmentId: 'a' },
            t3: { type: 'loop', fragmentId: 'b' },
          },
        }),
        section({ id: 's2', name: 'Outro', bars: 2, tempo: own({ bpm: 90 }), key: own(unknownKey), cells: { t1: { type: 'loop', fragmentId: 'd' } } }),
      ],
      params: inheritedParams,
    }
    expect(songPartsOf({ grid, library })).toEqual([
      { name: 'Verse', seconds: 24, bpm: 120, key: aMinor, genre: 'house' },
      { name: 'Outro', seconds: (2 * 4 * 60) / 90, bpm: 90, key: unknownKey, genre: undefined },
    ])
  })

  it('looks for the genre inside nested sections too', () => {
    const nested: Grid = {
      tracks: [tracks[0] ?? { id: 't1', name: 'Drums' }],
      sections: [section({ cells: { t1: { type: 'loop', fragmentId: 'c' } } })],
      params: inheritedParams,
    }
    const grid: Grid = { tracks, sections: [section({ cells: { t1: { type: 'section', grid: nested } } })], params: inheritedParams }
    expect(songPartsOf({ grid, library })[0]?.genre).toBe('lo-fi')
  })
})

describe('renderedSongMetadataOf', () => {
  const section = (over: Partial<Section>): Section => ({
    id: 's',
    name: 'Verse',
    bars: 4,
    tempo: own({ bpm: 120 }),
    key: own(aMinor),
    cells: {},
    ...over,
  })
  const gridOf = (sections: readonly Section[]): GridWithinInput => ({ grid: { tracks: [], sections, params: inheritedParams } })

  it('declares the tempo, the bars of every pass, 4/4 and the key the sections share', () => {
    expect(renderedSongMetadataOf(gridOf([section({ id: 'a' }), section({ id: 'b', bars: 8, repeat: 2 })]))).toEqual({
      ...unknownMetadata,
      bpm: { type: 'declared', value: 120, by: 'grid' },
      bars: { type: 'declared', value: 20, by: 'grid' },
      meter: { type: 'declared', value: { beats: 4, unit: 4 }, by: 'grid' },
      key: { type: 'declared', value: { tonic: 9, mode: 'minor' }, by: 'grid' },
    })
  })

  it('leaves unknown a tempo or a key the sections do not share; a relative key is another key', () => {
    const metadata = renderedSongMetadataOf(
      gridOf([section({ id: 'a' }), section({ id: 'b', tempo: own({ bpm: 90 }), key: own(cMajor) })]),
    )
    expect([metadata.bpm, metadata.bars, metadata.key]).toEqual([{ type: 'unknown' }, { type: 'unknown' }, { type: 'unknown' }])
    expect(renderedSongMetadataOf(gridOf([section({ key: own(unknownKey) })])).key).toEqual({ type: 'unknown' })
  })

  it('reads the tempo and key the sections play in: the song’s, where they follow it', () => {
    const following = section({ id: 'a', tempo: inherited, key: inherited })
    const metadata = renderedSongMetadataOf({
      grid: { tracks: [], sections: [following], params: { tempo: own({ bpm: 95 }), key: own(cMajor) } },
    })
    expect([metadata.bpm, metadata.key]).toEqual([
      { type: 'declared', value: 95, by: 'grid' },
      { type: 'declared', value: { tonic: 0, mode: 'major' }, by: 'grid' },
    ])
  })
})

describe('estimateRenderCredits', () => {
  it('counts the upload like the composition: about 900 credits a minute each', () => {
    expect(estimateRenderCredits(60_000)).toEqual({ upload: 900, compose: 900, total: 1_800 })
    expect(estimateRenderCredits(16_000)).toEqual({ upload: 240, compose: 240, total: 480 })
  })
})
