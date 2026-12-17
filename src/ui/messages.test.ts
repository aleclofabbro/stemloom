import { describe, expect, it } from 'vitest'
import type { LoopFit } from '../domain/renderPlan.ts'
import { explainFit, explainNestedContext, explainRequestError, explainSilentStems, explainTiming, timingMark } from './messages.ts'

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

  it('says when a loop is stretched or moved further than it sounds like itself, and only then', () => {
    expect(explainFit({ ...fit, rate: 1.5, transposition: { type: 'transpose', semitones: -6 } })).toContain(
      'In amber: stretched this far its attacks smear, and moved this far its sound changes colour.',
    )
    expect(explainFit({ ...fit, rate: 4 / 3, transposition: { type: 'transpose', semitones: 5 } })).not.toContain('In amber')
  })

  it('says why a loop of unknown key is not transposed, but not in a section without a key', () => {
    expect(explainFit({ ...fit, transposition: { type: 'keep_original', reason: 'loop_key_unknown' } })).toContain('key?: not transposed')
    expect(explainFit({ ...fit, transposition: { type: 'keep_original', reason: 'section_key_unknown' } })).not.toContain('key?')
  })
})

describe('timingMark and explainTiming', () => {
  const conformed = { type: 'conformed', bpm: 90, bars: 4, ratio: 1.05, conform: 'stretch' } as const

  it('marks a loop stretched to its bars quietly, and one kept off them or too far off in amber', () => {
    expect(timingMark(conformed)).toEqual({ text: '↔ +5%', tone: 'quiet' })
    expect(timingMark({ ...conformed, ratio: 0.94, conform: 'keep' })).toEqual({ text: '−6% kept', tone: 'flag' })
    expect(timingMark({ type: 'loose', bpm: 180, bars: 4, barsRead: 8 })).toEqual({ text: '+100% off', tone: 'flag' })
    expect(timingMark({ type: 'exact', bpm: 90, bars: 4 })).toBeUndefined()
  })

  it('says by how much, and what was done', () => {
    expect(explainTiming(conformed)).toBe('↔ +5%: 5 % longer than its 4 bars at 90 BPM, stretched to last them exactly.')
    expect(explainTiming({ ...conformed, conform: 'keep' })).toContain('kept as cut: what overruns them is cut off')
    expect(explainTiming({ type: 'loose', bpm: 90, bars: 4, barsRead: 4.2 })).toContain('at 90 BPM it lasts 4.2 bars, not 4')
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
