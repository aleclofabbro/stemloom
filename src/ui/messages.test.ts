import { describe, expect, it } from 'vitest'
import type { LoopFit } from '../domain/renderPlan.ts'
import { explainFit, explainNestedContext, explainRequestError, explainSilentStems } from './messages.ts'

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

describe('explainSilentStems', () => {
  it('says why an instrumental gives back nearly the same audio', () => {
    expect(explainSilentStems({ variant: 'two_stems_v1', kept: ['instrumental'], silent: ['vocals'] })).toMatch(
      /^The vocals came back silent and were left out: this has no vocals/,
    )
  })

  it('names the silent parts of six, and says nothing when none was silent', () => {
    expect(explainSilentStems({ variant: 'six_stems_v1', kept: ['drums'], silent: ['guitar', 'vocals'] })).toBe(
      'Left out, because they came back silent: guitar, vocals. This music has none of those parts.',
    )
    expect(explainSilentStems({ variant: 'two_stems_v1', kept: ['vocals', 'instrumental'], silent: [] })).toBeUndefined()
  })
})

describe('explainNestedContext', () => {
  const verse = { name: 'Verse', bars: 4, tempo: { bpm: 90 }, key: { type: 'declared', key: { tonic: 9, mode: 'minor' } } } as const

  it('says the tempo and key it is fitted to, and what the cell cuts', () => {
    expect(explainNestedContext({ enclosing: verse, bars: 4 })).toBe(
      'Plays as one loop in Verse, at 90 BPM in Am: its own tempo and key are fitted to those.',
    )
    expect(explainNestedContext({ enclosing: verse, bars: 16 })).toMatch(/Its 16 bars are longer than the 4 bars of the cell: only the first 4 play there\.$/)
  })
})
