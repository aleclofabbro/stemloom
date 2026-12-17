import { describe, expect, it } from 'vitest'
import { createFakeGeneration } from '../adapters/api/fakeGeneration.ts'
import { createGridRenderer } from '../adapters/audio/gridRenderer.ts'
import { decodeWav } from '../adapters/audio/wav.ts'
import { foldFacts } from '../domain/facts.ts'
import { unknownMetadata, type SongRenderSource } from '../domain/fragment.ts'
import { declared } from '../domain/known.ts'
import type { GenerationPort } from '../domain/generation.ts'
import type { CellPlan, GridPlan } from '../domain/renderPlan.ts'
import { planSongRender } from '../domain/songRender.ts'
import { declaredKey } from '../domain/key.ts'
import { renderSong, type RenderStage } from './renderSong.ts'
import { testPorts } from './testPorts.ts'

const sampleRate = 1_000

const renderer = createGridRenderer({
  loopAudioOf: () => Promise.resolve({ type: 'decoded', channels: [new Float32Array(4_000).fill(0.5)], audibleStartSeconds: 0 }),
  stretch: ({ channels }) => Promise.resolve(channels),
  sampleRate,
})

const loop: CellPlan = {
  type: 'loop',
  source: { type: 'fragment', fragmentId: 'f', audioId: 'a', name: 'Loop' },
  timing: { type: 'exact', bpm: 120, bars: 2 },
  fit: {
    tempo: { type: 'declared', bpm: 120 },
    rate: 1,
    transposition: { type: 'transpose', semitones: 0 },
    periodBars: 2,
    periodSeconds: 4,
    sourceSeconds: 4,
    repetitions: [{ startSeconds: 0, seconds: 4 }],
  },
}

const section = (sectionId: string) => ({ sectionId, name: sectionId, bars: 2, seconds: 4, repeat: 1, tracks: [{ trackId: 't', cell: loop }] })

const gridPlan: GridPlan = [section('Verse'), section('Chorus')]

const part = (name: string) => ({ name, seconds: 4, bpm: 120, key: declaredKey({ tonic: 9, mode: 'minor' as const }), genre: 'house' })

const planned = planSongRender([part('Verse'), part('Chorus')])
if (planned.type === 'failed') throw new Error('no plan')
const plan = planned.value

const source: SongRenderSource = { from: 'Song', renderer: 'preview', seed: 42, transitions: plan.transitions }

const metadata = { ...unknownMetadata, bpm: declared({ value: 120, by: 'grid' }) }

const run = async (generation: GenerationPort) => {
  const ports = await testPorts()
  const stages: RenderStage[] = []
  const result = await renderSong({
    ports,
    generation,
    renderer,
    gridPlan,
    trackGains: { t: 1 },
    plan,
    name: 'Song · preview render',
    metadata,
    source,
    onStage: (stage) => stages.push(stage),
  })
  return { ports, stages, result }
}

describe('renderSong', () => {
  it('exports the mix, uploads it, composes from the plan and keeps the result with where it comes from', async () => {
    const { ports, stages, result } = await run(createFakeGeneration())
    expect(stages).toEqual(['preparing', 'uploading', 'composing'])
    if (result.type !== 'ok') throw new Error('the render failed')
    const facts = await ports.store.readFacts()
    expect(facts).toEqual([result.value.fact])
    const [fragment] = foldFacts(facts).library
    expect(fragment?.name).toBe('Song · preview render')
    expect(fragment?.origin).toEqual({ type: 'rendered_song', from: 'Song', renderer: 'preview', seed: 42, transitions: 1 })
    expect(fragment?.addedAt).toBe('2026-12-13T10:00:00.000Z')
    expect(fragment?.metadata).toEqual(metadata)
    expect(fragment?.audio.audibleSeconds).toBe(8)
    expect(await ports.store.readAudio(fragment?.audio.id ?? '')).toBeDefined()
  })

  it('renders, with the stand-in, the mix itself faded at the joint', async () => {
    const { ports, result } = await run(createFakeGeneration())
    if (result.type !== 'ok' || result.value.fact.type !== 'song_rendered') throw new Error('the render failed')
    const audio = await ports.store.readAudio(result.value.fact.fragment.audio.id)
    const left = audio === undefined ? undefined : decodeWav(audio.bytes)?.channels[0]
    // The joint is at 4 s: full level a second in, the floor at the joint, full level again a second from the end.
    const level = (seconds: number) => Math.abs(left?.[seconds * sampleRate] ?? 0)
    expect(level(4)).toBeCloseTo(level(1) * 0.15, 3)
    expect(level(7)).toBeCloseTo(level(1), 3)
    expect(level(3.25)).toBeLessThan(level(1))
  })

  it('stops at a refused upload: nothing is composed, nothing is kept', async () => {
    const calls: string[] = []
    const fake = createFakeGeneration({ failures: { uploadSong: { type: 'not_available_on_plan', message: 'Enterprise only.' } } })
    const generation: GenerationPort = { ...fake, renderSong: (request) => (calls.push('render'), fake.renderSong(request)) }
    const { ports, stages, result } = await run(generation)
    expect(result).toEqual({ type: 'failed', error: { type: 'not_available_on_plan', message: 'Enterprise only.' } })
    expect(stages).toEqual(['preparing', 'uploading'])
    expect(calls).toEqual([])
    expect(await ports.store.readFacts()).toEqual([])
  })

  it('gives back the failure of the composition', async () => {
    const error = { type: 'quota_exhausted', message: 'Out of credits.' } as const
    const { ports, result } = await run(createFakeGeneration({ failures: { renderSong: error } }))
    expect(result).toEqual({ type: 'failed', error })
    expect(await ports.store.readFacts()).toEqual([])
  })
})
