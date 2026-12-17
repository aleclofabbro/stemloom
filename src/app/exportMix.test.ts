import { describe, expect, it } from 'vitest'
import { createGridRenderer } from '../adapters/audio/gridRenderer.ts'
import { wavDurationSeconds } from '../adapters/audio/wav.ts'
import type { CellPlan, GridPlan, LoopFit } from '../domain/renderPlan.ts'
import { exportMix } from './exportMix.ts'

const sampleRate = 100

const renderer = createGridRenderer({
  loopAudioOf: () => Promise.resolve({ type: 'decoded', channels: [new Float32Array(200).fill(0.75)], audibleStartSeconds: 0 }),
  stretch: ({ channels }) => Promise.resolve(channels),
  sampleRate,
})

const fit: LoopFit = {
  tempo: { type: 'declared', bpm: 120 },
  rate: 1,
  transposition: { type: 'transpose', semitones: 0 },
  periodBars: 1,
  periodSeconds: 2,
  sourceSeconds: 2,
  repetitions: [{ startSeconds: 0, seconds: 2 }],
}

const loop = {
  type: 'loop',
  source: { type: 'fragment', fragmentId: 'f', audioId: 'a', name: 'Loop' },
  timing: { type: 'exact', bpm: 120, bars: 1 },
  fit,
} satisfies CellPlan

const plan: GridPlan = [
  {
    sectionId: 's',
    name: 'S',
    bars: 1,
    seconds: 2,
    repeat: 1,
    tracks: [
      { trackId: 'one', cell: loop },
      { trackId: 'two', cell: loop },
    ],
  },
]

const firstSample = (wav: Uint8Array): number => new DataView(wav.buffer).getInt16(44, true)

const headroom = 10 ** (-6 / 20)

describe('exportMix', () => {
  it('writes the tracks heard as a stereo WAV as long as the sections, at the master level', async () => {
    const { wav, leftOut } = await exportMix({ renderer, plan, trackGains: { one: 1, two: 0 } })
    expect(wavDurationSeconds(wav)).toBe(2)
    expect(new DataView(wav.buffer).getUint16(22, true)).toBe(2)
    expect(firstSample(wav)).toBe(Math.round(0.75 * headroom * 0x7fff))
    expect(leftOut).toEqual([])
  })

  it('exports a track played alone as loud as it is heard: the master is measured on every track', async () => {
    const alone = await exportMix({ renderer, plan, trackGains: { one: 1, two: 0 } })
    const both = await exportMix({ renderer, plan, trackGains: { one: 1, two: 1 } })
    // Both tracks sum to 1.5: still under the ceiling at the headroom, so the same gain for both files.
    expect(firstSample(both.wav)).toBe(Math.round(1.5 * headroom * 0x7fff))
    expect(firstSample(alone.wav) * 2).toBeCloseTo(firstSample(both.wav), -1)
  })

  it('plays each track at its volume', async () => {
    const { wav } = await exportMix({ renderer, plan, trackGains: { one: 0.5, two: 0 } })
    expect(firstSample(wav)).toBe(Math.round(0.375 * headroom * 0x7fff))
  })

  it('plays a cell at the gain its tweak and its clip give it, as the player does', async () => {
    const softer = { ...loop, fit: { ...fit, performance: { semitones: 0, gainDb: -6, formants: false } } }
    const tweaked: GridPlan = plan.map((section) => ({ ...section, tracks: [{ trackId: 'one', cell: softer }] }))
    const { wav } = await exportMix({ renderer, plan: tweaked, trackGains: { one: 1 } })
    expect(firstSample(wav)).toBe(Math.round(0.75 * 10 ** (-6 / 20) * headroom * 0x7fff))
  })

  it('writes silence when every track is muted', async () => {
    const { wav } = await exportMix({ renderer, plan, trackGains: {} })
    expect(wavDurationSeconds(wav)).toBe(2)
    expect(firstSample(wav)).toBe(0)
  })
})
