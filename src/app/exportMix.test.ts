import { describe, expect, it } from 'vitest'
import { createGridRenderer } from '../adapters/audio/gridRenderer.ts'
import { wavDurationSeconds } from '../adapters/audio/wav.ts'
import type { CellPlan, GridPlan } from '../domain/renderPlan.ts'
import { exportMix } from './exportMix.ts'

const sampleRate = 100

const renderer = createGridRenderer({
  loopAudioOf: () => Promise.resolve({ type: 'decoded', channels: [new Float32Array(200).fill(0.75)], audibleStartSeconds: 0 }),
  stretch: ({ channels }) => Promise.resolve(channels),
  sampleRate,
})

const loop: CellPlan = {
  type: 'loop',
  source: { type: 'fragment', fragmentId: 'f', audioId: 'a', name: 'Loop' },
  fit: {
    tempo: { type: 'declared', bpm: 120 },
    rate: 1,
    transposition: { type: 'transpose', semitones: 0 },
    periodBars: 1,
    periodSeconds: 2,
    sourceSeconds: 2,
    repetitions: [{ startSeconds: 0, seconds: 2 }],
  },
}

const plan: GridPlan = [
  {
    sectionId: 's',
    name: 'S',
    bars: 1,
    seconds: 2,
    tracks: [
      { trackId: 'one', cell: loop },
      { trackId: 'two', cell: loop },
    ],
  },
]

const firstSample = (wav: Uint8Array): number => new DataView(wav.buffer).getInt16(44, true)

describe('exportMix', () => {
  it('writes the audible tracks as a stereo WAV as long as the sections', async () => {
    const { wav, leftOut } = await exportMix({ renderer, plan, audibleTrackIds: ['one'] })
    expect(wavDurationSeconds(wav)).toBe(2)
    expect(new DataView(wav.buffer).getUint16(22, true)).toBe(2)
    expect(firstSample(wav)).toBe(Math.round(0.75 * 0x7fff))
    expect(leftOut).toEqual([])
  })

  it('turns a mix over full scale down instead of clipping it', async () => {
    const { wav } = await exportMix({ renderer, plan, audibleTrackIds: ['one', 'two'] })
    expect(firstSample(wav)).toBe(0x7fff)
  })

  it('writes silence when every track is muted', async () => {
    const { wav } = await exportMix({ renderer, plan, audibleTrackIds: [] })
    expect(wavDurationSeconds(wav)).toBe(2)
    expect(firstSample(wav)).toBe(0)
  })
})
