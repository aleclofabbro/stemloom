import { describe, expect, it } from 'vitest'
import {
  planLoop,
  planSection,
  writeLoopDescription,
  writeSectionPrompt,
  type BriefProblem,
  type LoopBrief,
  type SectionBrief,
} from './brief.ts'
import { readKey } from './key.ts'

const am = readKey('Am')
if (am === undefined) throw new Error('key')

const lofi: SectionBrief = {
  style: 'lo-fi hip hop',
  instruments: 'dusty Rhodes, upright bass, brushed drums',
  mood: 'warm, nostalgic.',
  bpm: 90,
  key: am,
  bars: 4,
  voice: { type: 'instrumental' },
}

const drums: LoopBrief = { description: 'Tight boom-bap drums, dry.', bpm: 90, key: undefined, bars: 4 }

type Outcome = { readonly type: 'ok' } | { readonly type: 'failed'; readonly error: readonly BriefProblem[] }

const problemTypes = (outcome: Outcome) => (outcome.type === 'failed' ? outcome.error.map(({ type }) => type) : [])

describe('writeSectionPrompt', () => {
  it('writes the long prompt from the fields, ending with the loop instruction', () => {
    expect(writeSectionPrompt(lofi)).toBe(
      'An instrumental lo-fi hip hop section at 90 BPM in A minor. ' +
        'Instruments: dusty Rhodes, upright bass, brushed drums. Mood: warm, nostalgic. ' +
        'Keep a steady groove that loops cleanly: no intro, no fade-out, no ending.',
    )
  })

  it('leaves out what the brief does not say', () => {
    expect(writeSectionPrompt({ ...lofi, instruments: ' ', mood: '', bpm: undefined, key: undefined })).toBe(
      'An instrumental lo-fi hip hop section. Keep a steady groove that loops cleanly: no intro, no fade-out, no ending.',
    )
  })

  it('asks for vocals in the given language with the exact lyrics', () => {
    const prompt = writeSectionPrompt({
      ...lofi,
      voice: { type: 'vocals', language: 'Italian', lyrics: 'Roma de notte\nce sta la luna' },
    })
    expect(prompt).toMatch(/^A lo-fi hip hop section with vocals at 90 BPM in A minor\./)
    expect(prompt).toMatch(/Vocals sung in Italian, with exactly these lyrics:\nRoma de notte\nce sta la luna$/)
  })
})

describe('planSection', () => {
  it('plans the request and declares tempo, key and genre from the brief', () => {
    const plan = planSection(lofi)
    if (plan.type !== 'ok') throw new Error('expected a plan')
    // 4 bars at 90 BPM.
    expect(plan.value.request).toEqual({ prompt: writeSectionPrompt(lofi), durationMs: 10_667, instrumental: true })
    expect(plan.value.name).toBe('Lo-fi hip hop')
    expect(plan.value.metadata).toEqual({
      bpm: { type: 'declared', value: 90, by: 'brief' },
      bars: { type: 'declared', value: 4, by: 'brief' },
      // The prompt of a section names no meter.
      meter: { type: 'unknown' },
      key: { type: 'declared', value: am, by: 'brief' },
      instrument: { type: 'unknown' },
      genre: { type: 'declared', value: 'lo-fi', by: 'brief' },
      conform: 'stretch',
    })
  })

  it('leaves the genre unknown when the style names none of the vocabulary', () => {
    const plan = planSection({ ...lofi, style: 'dreamy cinematic' })
    expect(plan.type === 'ok' ? plan.value.metadata.genre : plan).toEqual({ type: 'unknown' })
  })

  it('keeps the key unknown when the brief leaves it out', () => {
    const plan = planSection({ ...lofi, key: undefined })
    expect(plan.type === 'ok' ? plan.value.metadata.key.type : plan).toBe('unknown')
  })

  it('says how many bars fit at the tempo when the section is too short or too long', () => {
    // A bar at 90 BPM lasts 2.67 s: 3 to 11 bars make 8 to 30 s.
    const outcome = planSection({ ...lofi, bars: 16 })
    expect(outcome.type === 'failed' ? outcome.error : outcome).toEqual([
      { type: 'section_bars_out_of_range', minBars: 3, maxBars: 11 },
    ])
  })

  it.each([
    [{ style: '', instruments: '', mood: ' ' }, ['nothing_described']],
    [{ bars: 2 }, ['section_bars_out_of_range']],
    [{ bars: 16 }, ['section_bars_out_of_range']],
    [{ bpm: 0 }, ['tempo_out_of_range']],
    [{ bpm: undefined }, ['missing_tempo']],
    [{ voice: { type: 'vocals', language: '', lyrics: '' } }, ['missing_language', 'missing_lyrics']],
  ] as const)('%j is refused: %j', (change, problems) => {
    expect(problemTypes(planSection({ ...lofi, ...change }))).toEqual(problems)
  })
})

describe('planLoop', () => {
  it('turns bars into seconds at the tempo and declares tempo, bars and genre', () => {
    const plan = planLoop(drums)
    if (plan.type !== 'ok') throw new Error('expected a plan')
    expect(plan.value.request).toEqual({
      description: 'Tight boom-bap drums, dry. 90 BPM, 4 bars of 4/4. Seamless loop.',
      durationSeconds: 10.67,
      promptInfluence: 0.5,
    })
    expect(plan.value.metadata).toEqual({
      bpm: { type: 'declared', value: 90, by: 'brief' },
      bars: { type: 'declared', value: 4, by: 'brief' },
      meter: { type: 'declared', value: { beats: 4, unit: 4 }, by: 'brief' },
      key: { type: 'unknown' },
      instrument: { type: 'unknown' },
      genre: { type: 'declared', value: 'boom bap', by: 'brief' },
      conform: 'stretch',
    })
  })

  it('spells the key out when there is one', () => {
    expect(writeLoopDescription({ ...drums, bpm: 90, key: am, bars: 1 })).toBe(
      'Tight boom-bap drums, dry. 90 BPM, 1 bar of 4/4, in A minor. Seamless loop.',
    )
  })

  it('refuses bars longer than a generated loop can last, saying how many fit', () => {
    // At 90 BPM a bar lasts 2.67 s: 11 bars fit in 30 s, 12 do not.
    expect(planLoop({ ...drums, bars: 11 }).type).toBe('ok')
    const tooLong = planLoop({ ...drums, bars: 12 })
    expect(tooLong.type === 'failed' ? tooLong.error : tooLong).toEqual([{ type: 'loop_too_long', maxBars: 11 }])
  })

  it.each([
    [{ description: ' ' }, ['nothing_described']],
    [{ bars: 2.5 }, ['bars_not_whole']],
    [{ bpm: Number.NaN }, ['tempo_out_of_range']],
    [{ bpm: undefined }, ['missing_tempo']],
  ] as const)('%j is refused: %j', (change, problems) => {
    expect(problemTypes(planLoop({ ...drums, ...change }))).toEqual(problems)
  })
})
