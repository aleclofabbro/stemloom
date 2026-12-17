import { describe, expect, it } from 'vitest'
import type { CellPlan, GridPlan, LoopFit, SectionPlan } from '../../domain/renderPlan.ts'
import { createGridRenderer, mixdownOf, type LoopAudio, type Stretch, type TrackAudio } from './gridRenderer.ts'

// 100 samples a second keep the numbers readable: a 4 s section is 400 samples.
const sampleRate = 100

const constant = (value: number, seconds: number) => new Float32Array(seconds * sampleRate).fill(value)

// Two silent samples, then one second of 0.5: the loop starts at 0.02 s.
const clips: Readonly<Record<string, LoopAudio>> = {
  'audio-loop': {
    type: 'decoded',
    channels: [Float32Array.of(0, 0, ...constant(0.5, 1))],
    audibleStartSeconds: 0.02,
  },
  'audio-gone': { type: 'missing' },
}

// A stand-in for the stretcher: the right length, and a value that tells what it was asked.
const rendererWith = () => {
  const asked: { readonly rate: number; readonly semitones: number; readonly length: number; readonly input: number }[] = []
  const formants: boolean[] = []
  const stretch: Stretch = ({ channels, rate, semitones, length, formants: kept }) => {
    asked.push({ rate, semitones, length, input: channels[0]?.length ?? 0 })
    formants.push(kept)
    return Promise.resolve(channels.map(() => new Float32Array(length).fill(0.25)))
  }
  const renderer = createGridRenderer({
    loopAudioOf: (audioId) => Promise.resolve(clips[audioId] ?? { type: 'missing' }),
    stretch,
    sampleRate,
  })
  return { renderer, asked, formants }
}

const fit = (changes: Partial<LoopFit> = {}): LoopFit => ({
  tempo: { type: 'declared', bpm: 120 },
  rate: 1,
  transposition: { type: 'transpose', semitones: 0 },
  periodBars: 1,
  periodSeconds: 2,
  sourceSeconds: 1,
  repetitions: [
    { startSeconds: 0, seconds: 2 },
    { startSeconds: 2, seconds: 2 },
  ],
  ...changes,
})

const loop = (changes: Partial<LoopFit> = {}, audioId = 'audio-loop'): CellPlan => ({
  type: 'loop',
  source: { type: 'fragment', fragmentId: 'f', audioId, name: audioId },
  timing: { type: 'exact', bpm: 120, bars: 1 },
  fit: fit(changes),
})

const section = (cells: Readonly<Record<string, CellPlan>>, sectionId = 's'): SectionPlan => ({
  sectionId,
  name: sectionId,
  bars: 2,
  seconds: 4,
  repeat: 1,
  tracks: Object.entries(cells).map(([trackId, cell]) => ({ trackId, cell })),
})

const valuesAt = (audio: TrackAudio | undefined, indices: readonly number[]): readonly (number | undefined)[] =>
  audio?.type === 'audible' ? indices.map((index) => audio.channels[0]?.[index]) : []

describe('createGridRenderer', () => {
  it('lays a loop already at the section tempo along the section, from its first sound, without stretching', async () => {
    const { renderer, asked } = rendererWith()
    const grid = await renderer.render([section({ a: loop() })])
    const audio = grid.sections[0]?.tracks[0]?.audio
    expect(grid.sections[0]?.length).toBe(400)
    expect(audio?.type === 'audible' && audio.channels.map(({ length }) => length)).toEqual([400, 400])
    // One second of sound and one of silence, twice.
    expect(valuesAt(audio, [0, 50, 150, 200, 250, 399])).toEqual([0.5, 0.5, 0, 0.5, 0.5, 0])
    expect(asked).toEqual([])
  })

  it('stretches one pass of a loop to the section tempo and key, once for every section that uses it', async () => {
    const { renderer, asked } = rendererWith()
    const faster = loop({ rate: 4 / 3, transposition: { type: 'transpose', semitones: 3 } })
    const grid = await renderer.render([section({ a: faster }, 'one'), section({ a: faster }, 'two')])
    expect(asked).toEqual([{ rate: 4 / 3, semitones: 3, length: 75, input: 100 }])
    expect(valuesAt(grid.sections[1]?.tracks[0]?.audio, [0, 70, 80, 200, 270, 280])).toEqual([0.25, 0.25, 0, 0.25, 0.25, 0])
  })

  it('shifts a tweaked cell by its semitones on top of the key, keeping the formants if its clip does', async () => {
    const { renderer, asked, formants } = rendererWith()
    const shifted = loop({ transposition: { type: 'transpose', semitones: 3 }, performance: { semitones: 2, gainDb: 0, formants: true } })
    await renderer.render([section({ a: shifted, b: loop({ transposition: { type: 'transpose', semitones: 3 } }) })])
    expect(asked.map(({ semitones }) => semitones)).toEqual([5, 3])
    expect(formants).toEqual([true, false])
  })

  it('plays a cell at its gain, fitted once whatever the gain', async () => {
    const { renderer, asked } = rendererWith()
    const louder = loop({ rate: 2, performance: { semitones: 0, gainDb: 20 * Math.log10(2), formants: false } })
    const grid = await renderer.render([section({ a: louder, b: loop({ rate: 2 }) })])
    expect(asked).toHaveLength(1)
    const [a, b] = grid.sections[0]?.tracks ?? []
    expect(valuesAt(a?.audio, [20])[0]).toBeCloseTo(0.5, 6)
    expect(valuesAt(b?.audio, [20])).toEqual([0.25])
  })

  it('renders a section that repeats once per pass, each with audio of its own', async () => {
    const { renderer } = rendererWith()
    const grid = await renderer.render([{ ...section({ a: loop() }, 'verse'), repeat: 3 }, section({ a: loop() }, 'chorus')])
    expect(grid.sections.map(({ sectionId, length }) => `${sectionId} ${String(length)}`)).toEqual([
      'verse 400',
      'verse 400',
      'verse 400',
      'chorus 400',
    ])
    const passes = grid.sections.map(({ tracks }) => tracks[0]?.audio)
    expect(passes.map((audio) => valuesAt(audio, [50, 150, 250]))).toEqual(Array(4).fill([0.5, 0, 0.5]))
    // The seams are eased in place: no two passes share their samples.
    const channels = passes.map((audio) => (audio?.type === 'audible' ? audio.channels[0] : undefined))
    expect(new Set(channels).size).toBe(4)
    expect(mixdownOf({ grid, gainOf: () => 1 })[0]).toHaveLength(1600)
  })

  it('never gives more than one period of a stretched loop', async () => {
    const { renderer, asked } = rendererWith()
    await renderer.render([section({ a: loop({ rate: 0.25 }) })])
    expect(asked.map(({ length }) => length)).toEqual([200])
  })

  it('keeps empty and unplayable cells silent', async () => {
    const { renderer } = rendererWith()
    const grid = await renderer.render([
      section({ a: { type: 'silent' }, b: { type: 'unplayable', reason: { type: 'tempo_unknown' } } }),
    ])
    expect(grid.sections[0]?.tracks).toEqual([
      { trackId: 'a', audio: { type: 'silent' } },
      { trackId: 'b', audio: { type: 'silent' } },
    ])
    expect(grid.leftOut).toEqual([])
  })

  it('leaves out a loop whose audio is gone, once by name, and plays the rest', async () => {
    const { renderer } = rendererWith()
    const gone = loop({}, 'audio-gone')
    const grid = await renderer.render([section({ a: gone, b: loop() }, 'one'), section({ a: gone }, 'two')])
    expect(grid.leftOut).toEqual([{ name: 'audio-gone', reason: 'missing' }])
    expect(grid.sections[0]?.tracks.map(({ audio }) => audio.type)).toEqual(['silent', 'audible'])
  })

  it('plays a nested grid as one loop: its tracks mixed, then fitted to the section', async () => {
    const { renderer, asked } = rendererWith()
    const nested: GridPlan = [section({ x: loop(), y: loop() }, 'inner')]
    const cell: CellPlan = {
      type: 'loop',
      source: { type: 'nested', sections: nested, gains: {} },
      timing: { type: 'exact', bpm: 120, bars: 2 },
      fit: fit({ periodSeconds: 4, sourceSeconds: 4, repetitions: [{ startSeconds: 0, seconds: 4 }] }),
    }
    const grid = await renderer.render([section({ a: cell })])
    // Two tracks of 0.5 sum to 1, where the inner loops sound.
    expect(valuesAt(grid.sections[0]?.tracks[0]?.audio, [0, 50, 150, 250, 350])).toEqual([1, 1, 0, 1, 0])
    expect(asked).toEqual([])
  })

  it('mixes a nested grid with the volume of its tracks', async () => {
    const { renderer } = rendererWith()
    const nested: GridPlan = [section({ x: loop(), y: loop() }, 'inner')]
    const cell: CellPlan = {
      type: 'loop',
      source: { type: 'nested', sections: nested, gains: { x: 0.5 } },
      timing: { type: 'exact', bpm: 120, bars: 2 },
      fit: fit({ periodSeconds: 4, sourceSeconds: 4, repetitions: [{ startSeconds: 0, seconds: 4 }] }),
    }
    const grid = await renderer.render([section({ a: cell })])
    expect(valuesAt(grid.sections[0]?.tracks[0]?.audio, [50])).toEqual([0.75])
  })

  it('eases the steps where sections meet and at the edges, so that nothing clicks', async () => {
    // 1000 samples a second: the 4 ms seams are 4 samples wide.
    const renderer = createGridRenderer({
      loopAudioOf: () => Promise.resolve({ type: 'decoded', channels: [constant(0.5, 20)], audibleStartSeconds: 0 }),
      stretch: () => Promise.reject(new Error('not asked')),
      sampleRate: 1000,
    })
    const fill = loop({ sourceSeconds: 2, repetitions: [{ startSeconds: 0, seconds: 2 }] })
    const short: SectionPlan = { ...section({ a: fill }, 'one'), seconds: 2 }
    const grid = await renderer.render([short, { ...short, sectionId: 'two' }])
    const first = grid.sections[0]?.tracks[0]?.audio
    const second = grid.sections[1]?.tracks[0]?.audio
    // Out of silence and back into it: from zero, to zero.
    expect(valuesAt(first, [0])).toEqual([0])
    expect(valuesAt(second, [1999])).toEqual([0])
    // Where the same level goes on from one section into the next, nothing to ease.
    expect(valuesAt(first, [1999])).toEqual([0.5])
    expect(valuesAt(second, [0, 1000])).toEqual([0.5, 0.5])
  })

  it('joins the end of a looped section to its start instead of fading both to silence', async () => {
    const renderer = createGridRenderer({
      loopAudioOf: () => Promise.resolve({ type: 'decoded', channels: [constant(0.5, 20)], audibleStartSeconds: 0 }),
      stretch: () => Promise.reject(new Error('not asked')),
      sampleRate: 1000,
    })
    const fill = loop({ sourceSeconds: 2, repetitions: [{ startSeconds: 0, seconds: 2 }] })
    const once = await renderer.render([{ ...section({ a: fill }), seconds: 2 }])
    const looped = await renderer.renderLoop([{ ...section({ a: fill }), seconds: 2 }])
    expect(valuesAt(once.sections[0]?.tracks[0]?.audio, [0, 1999])).toEqual([0, 0])
    expect(valuesAt(looped.sections[0]?.tracks[0]?.audio, [0, 1999])).toEqual([0.5, 0.5])
  })

  it('keeps apart the same loop kept as cut and stretched to its bars', async () => {
    const { renderer, asked } = rendererWith()
    // One second of sound in bars of two: kept, half of each pass is silent; stretched, it fills them.
    const kept = await renderer.render([section({ a: loop() })])
    const stretched = await renderer.render([section({ a: loop({ rate: 0.5, tempo: { type: 'declared', bpm: 60 } }) })])
    expect(asked).toEqual([{ rate: 0.5, semitones: 0, length: 200, input: 100 }])
    expect(valuesAt(kept.sections[0]?.tracks[0]?.audio, [50, 150])).toEqual([0.5, 0])
    expect(valuesAt(stretched.sections[0]?.tracks[0]?.audio, [50, 150])).toEqual([0.25, 0.25])
  })

  it('forgets the fitted loops on request', async () => {
    const { renderer, asked } = rendererWith()
    const plan = [section({ a: loop({ rate: 2 }) })]
    await renderer.render(plan)
    await renderer.render(plan)
    expect(asked).toHaveLength(1)
    renderer.forgetAll()
    await renderer.render(plan)
    expect(asked).toHaveLength(2)
  })
})

describe('mixdownOf', () => {
  it('sums the tracks that play and joins the sections', async () => {
    const { renderer } = rendererWith()
    const grid = await renderer.render([section({ a: loop(), b: loop() }, 'one'), section({ a: loop() }, 'two')])
    const all = mixdownOf({ grid, gainOf: () => 1 })
    const onlyB = mixdownOf({ grid, gainOf: (trackId) => (trackId === 'b' ? 0.5 : 0) })
    expect(all.map(({ length }) => length)).toEqual([800, 800])
    expect([all[0]?.[0], all[0]?.[400]]).toEqual([1, 0.5])
    expect([onlyB[0]?.[0], onlyB[0]?.[400]]).toEqual([0.25, 0])
  })
})
