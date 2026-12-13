import { describe, expect, it } from 'vitest'
import { barsToSeconds } from '../../domain/bars.ts'
import { demoLoops } from '../../domain/demoPack.ts'
import { audibleSpanOf } from './clip.ts'
import { demoLoopSamples, demoSampleRate, synthesizeDemoLoop } from './demoSynth.ts'
import { peakOf } from './samples.ts'
import { wavDurationSeconds } from './wav.ts'

describe('the demo pack as sound', () => {
  it.each(demoLoops.map((loop) => [loop.name, loop] as const))('%s lasts its bars at its tempo', (_, loop) => {
    const seconds = barsToSeconds({ bars: loop.bars, tempo: { bpm: loop.bpm } })
    expect(wavDurationSeconds(synthesizeDemoLoop(loop).bytes)).toBeCloseTo(seconds, 3)
  })

  // The library plays a loop from its first sound: one that opened on silence would come in early.
  it.each(demoLoops.map((loop) => [loop.name, loop] as const))('%s sounds from its first sample', (_, loop) => {
    const span = audibleSpanOf({ channels: [demoLoopSamples(loop)], sampleRate: demoSampleRate })
    expect(span.startSeconds).toBeLessThan(0.005)
    expect(span.seconds).toBeGreaterThan(barsToSeconds({ bars: loop.bars - 0.5, tempo: { bpm: loop.bpm } }))
  })

  it('is as loud as each loop says, and never clips', () => {
    demoLoops.forEach((loop) => {
      expect(peakOf([demoLoopSamples(loop)])).toBeCloseTo(loop.peak, 5)
    })
  })

  it('gives the same samples every time', () => {
    const [drums] = demoLoops
    if (drums === undefined) throw new Error('demo pack')
    expect(demoLoopSamples(drums)).toEqual(demoLoopSamples(drums))
  })
})
