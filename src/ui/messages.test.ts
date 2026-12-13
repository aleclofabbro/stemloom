import { describe, expect, it } from 'vitest'
import type { LoopFit } from '../domain/renderPlan.ts'
import { explainFit, explainRequestError } from './messages.ts'

describe('explainRequestError', () => {
  it("shows the generator's suggestion for a refused prompt", () => {
    expect(
      explainRequestError({ type: 'bad_prompt', message: 'Names an artist.', suggestion: 'A dreamy synth-pop song' }),
    ).toEqual({ title: 'The prompt was refused', detail: 'Names an artist. Suggestion: A dreamy synth-pop song' })
  })

  it('names exhausted credits', () => {
    expect(explainRequestError({ type: 'quota_exhausted', message: 'Quota exceeded.' }).title).toBe('Out of credits')
  })
})

describe('explainFit', () => {
  const fit: LoopFit = {
    tempo: { type: 'declared', bpm: 90 },
    rate: 1,
    transposition: { type: 'transpose', semitones: 0 },
    periodBars: 2,
    periodSeconds: 5.3,
    sourceSeconds: 5.3,
    repetitions: [{ startSeconds: 0, seconds: 5.3 }],
  }

  it('says only how long a pass is for a loop played as it is', () => {
    expect(explainFit(fit)).toBe('One pass lasts 2 bars of this section (0:05).')
  })

  it('puts every figure of the cell into words', () => {
    const text = explainFit({
      ...fit,
      tempo: { type: 'estimated_from_duration', bpm: 100, bars: 4 },
      rate: 0.9,
      transposition: { type: 'transpose', semitones: -3 },
    })
    expect(text).toContain('×0.90: its speed here')
    expect(text).toContain('−3 st: semitones it is moved by')
    expect(text).toContain('~100 BPM: its tempo is a guess from its length, as 4 bars')
  })

  it('says why a loop of unknown key is not transposed, but not in a section without a key', () => {
    expect(explainFit({ ...fit, transposition: { type: 'keep_original', reason: 'loop_key_unknown' } })).toContain('key?: not transposed')
    expect(explainFit({ ...fit, transposition: { type: 'keep_original', reason: 'section_key_unknown' } })).not.toContain('key?')
  })
})
