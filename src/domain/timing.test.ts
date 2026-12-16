import { describe, expect, it } from 'vitest'
import { barsToSeconds, type Meter } from './bars.ts'
import { unknownMetadata, type FragmentMetadata } from './fragment.ts'
import { declared, unknown, type Known } from './known.ts'
import { loopTempoOf, offsetOf, ownTimingOf, timingOf, timingTolerances, type PlayableTiming, type Timing } from './timing.ts'

const fourBarsAt90 = barsToSeconds({ bars: 4, tempo: { bpm: 90 } })

type Described = { readonly bpm?: number; readonly bars?: number; readonly meter?: Meter; readonly conform?: FragmentMetadata['conform'] }

const described = ({ bpm, bars, meter, conform = 'stretch' }: Described): FragmentMetadata => ({
  ...unknownMetadata,
  bpm: bpm === undefined ? unknown : declared({ value: bpm, by: 'file_name' }),
  bars: bars === undefined ? unknown : declared({ value: bars, by: 'file_name' }),
  meter: meter === undefined ? unknown : declared({ value: meter, by: 'user' }),
  conform,
})

const timing = ({ seconds, ...metadata }: Described & { readonly seconds: number }): Timing =>
  timingOf({ metadata: described(metadata), audibleSeconds: seconds, sectionTempo: { bpm: 90 } })

describe('timingOf, with tempo and bars declared', () => {
  it('is exact when the bars last the length at the tempo, within 1 %', () => {
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 })).toEqual({ type: 'exact', bpm: 90, bars: 4 })
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 1.009 })).toMatchObject({ type: 'exact' })
  })

  it('is exact up to 12 % short: the silence after its last sound is not measured', () => {
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 0.96 })).toEqual({ type: 'exact', bpm: 90, bars: 4 })
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 0.89 })).toMatchObject({ type: 'exact' })
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 0.87 })).toMatchObject({ type: 'loose' })
  })

  it('is conformed from 1 % to 12 % long, saying by how much and what to do about it', () => {
    const long = timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 1.05 })
    expect(long).toMatchObject({ type: 'conformed', bpm: 90, bars: 4, conform: 'stretch' })
    expect(long.type === 'conformed' && long.ratio).toBeCloseTo(1.05, 10)
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 1.11, conform: 'keep' })).toMatchObject({
      type: 'conformed',
      conform: 'keep',
    })
  })

  it('is loose past 12 %: a declaration is wrong, and the bars it lasts are said', () => {
    expect(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 1.13 })).toMatchObject({ type: 'loose', bpm: 90, bars: 4 })
    // Declared at twice its tempo: at 180, its length is 8 bars, not 4.
    const doubled = timing({ bpm: 180, bars: 4, seconds: fourBarsAt90 })
    expect(doubled).toMatchObject({ type: 'loose', bpm: 180, bars: 4 })
    expect(doubled.type === 'loose' && doubled.barsRead).toBeCloseTo(8, 10)
  })

  it('reads 10.67 s declared as 4 bars: exact at 90 BPM and at 85, conformed at 95, loose at 120', () => {
    expect(timing({ bpm: 90, bars: 4, seconds: 10.67 })).toMatchObject({ type: 'exact' })
    expect(timing({ bpm: 85, bars: 4, seconds: 10.67 })).toMatchObject({ type: 'exact', bpm: 85 })
    expect(timing({ bpm: 95, bars: 4, seconds: 10.67 })).toMatchObject({ type: 'conformed' })
    expect(timing({ bpm: 120, bars: 4, seconds: 10.67 })).toMatchObject({ type: 'loose' })
  })

  it('counts the bars in their meter: 2 bars of 6/8 at 90 last 4 s', () => {
    const sixEight: Meter = { beats: 6, unit: 8 }
    expect(timing({ bpm: 90, bars: 2, meter: sixEight, seconds: 4 })).toEqual({ type: 'exact', bpm: 90, bars: 2 })
    expect(timing({ bpm: 90, bars: 2, meter: sixEight, seconds: 4.2 })).toMatchObject({ type: 'conformed' })
    // The same 4 s in 4/4 are a bar and a half, of two.
    expect(timing({ bpm: 90, bars: 2, seconds: 4 })).toMatchObject({ type: 'loose' })
  })
})

describe('timingOf, with bars alone', () => {
  it('gives the tempo at which they last the length: 10.67 s as 4 bars is 89.97 BPM', () => {
    const found = timing({ bars: 4, seconds: 10.67 })
    expect(found).toMatchObject({ type: 'exact', bars: 4 })
    expect(found.type === 'exact' && found.bpm).toBeCloseTo(89.97, 2)
  })

  it('reads them in their meter', () => {
    const found = timing({ bars: 2, meter: { beats: 6, unit: 8 }, seconds: 4 })
    expect(found.type === 'exact' && found.bpm).toBeCloseTo(90, 10)
  })

  it('gives way to them over an estimated tempo', () => {
    const metadata: FragmentMetadata = {
      ...described({ bars: 4 }),
      bpm: { type: 'estimated', value: 120, by: 'api', confidence: 'medium' },
    }
    expect(ownTimingOf({ metadata, audibleSeconds: fourBarsAt90 })).toEqual({ type: 'exact', bpm: 90, bars: 4 })
  })

  it('is no loop when they would play it past the tempos a loop has', () => {
    expect(timing({ bars: 1, seconds: 0.2 })).toEqual({ type: 'untimed', reason: 'one_shot' })
    expect(timing({ bars: 1, seconds: 60 })).toEqual({ type: 'untimed', reason: 'too_long' })
  })
})

describe('timingOf, with a tempo alone', () => {
  it('reads the bars it lasts, rounded: exact within 1 % long, or short', () => {
    expect(timing({ bpm: 90, seconds: 10.67 })).toEqual({ type: 'exact', bpm: 90, bars: 4 })
    expect(timing({ bpm: 90, seconds: fourBarsAt90 * 0.95 })).toEqual({ type: 'exact', bpm: 90, bars: 4 })
  })

  it('is loose further off, and stretches nothing: no bars were declared to stretch it to', () => {
    const found = timing({ bpm: 90, seconds: fourBarsAt90 * 1.05 })
    expect(found).toMatchObject({ type: 'loose', bpm: 90, bars: 4 })
    expect(found.type === 'loose' && found.barsRead).toBeCloseTo(4.2, 10)
  })
})

describe('timingOf, with neither', () => {
  it('guesses from the length in the section, as a power of two bars', () => {
    const found = timing({ seconds: 10.67 })
    expect(found).toMatchObject({ type: 'guessed', bars: 4 })
    expect(found.type === 'guessed' && found.bpm).toBeCloseTo(89.97, 2)
  })

  it('has no timing for a one-shot, a whole song or no length', () => {
    expect(timing({ seconds: 0.2 })).toEqual({ type: 'untimed', reason: 'one_shot' })
    expect(timing({ seconds: 120 })).toEqual({ type: 'untimed', reason: 'too_long' })
    expect(timing({ bpm: 90, bars: 4, seconds: 0 })).toEqual({ type: 'untimed', reason: 'no_length' })
  })

  it('leaves the guess to the section when asked without one', () => {
    expect(ownTimingOf({ metadata: described({}), audibleSeconds: 10.67 })).toEqual({ type: 'unanchored' })
  })
})

describe('timingTolerances', () => {
  it('are 1 % and 12 %', () => {
    expect(timingTolerances).toEqual({ exact: 0.01, conformable: 0.12 })
  })
})

describe('loopTempoOf', () => {
  const tempoOf = ({ found, metadata }: { readonly found: Timing; readonly metadata: FragmentMetadata }) =>
    loopTempoOf({ timing: found as PlayableTiming, metadata })

  it('plays a conformed loop stretched from the tempo at which its bars last its length', () => {
    const metadata = described({ bpm: 90, bars: 4 })
    const found = timingOf({ metadata, audibleSeconds: fourBarsAt90 * 1.05, sectionTempo: { bpm: 90 } })
    const played = tempoOf({ found, metadata })
    expect(played.type).toBe('declared')
    expect(played.bpm).toBeCloseTo(90 / 1.05, 10)
  })

  it('plays one kept as cut from its declared tempo', () => {
    const metadata = described({ bpm: 90, bars: 4, conform: 'keep' })
    const found = timingOf({ metadata, audibleSeconds: fourBarsAt90 * 1.05, sectionTempo: { bpm: 90 } })
    expect(tempoOf({ found, metadata })).toEqual({ type: 'declared', bpm: 90 })
  })

  it('says how a tempo was known: estimated, guessed, or given by bars', () => {
    const estimated: Known<number> = { type: 'estimated', value: 88, by: 'api', confidence: 'low' }
    const byApi = { ...unknownMetadata, bpm: estimated }
    expect(tempoOf({ found: timingOf({ metadata: byApi, audibleSeconds: 10.67, sectionTempo: { bpm: 90 } }), metadata: byApi })).toEqual({
      type: 'estimated',
      bpm: 88,
      by: 'api',
    })
    const guessed = timingOf({ metadata: unknownMetadata, audibleSeconds: 10.67, sectionTempo: { bpm: 90 } })
    expect(tempoOf({ found: guessed, metadata: unknownMetadata })).toMatchObject({ type: 'estimated_from_duration', bars: 4 })
    const byBars = { ...byApi, bars: declared({ value: 4, by: 'user' }) }
    const fromBars = timingOf({ metadata: byBars, audibleSeconds: fourBarsAt90, sectionTempo: { bpm: 120 } })
    expect(tempoOf({ found: fromBars, metadata: byBars })).toEqual({ type: 'declared', bpm: 90 })
  })
})

describe('offsetOf', () => {
  it('says how far off its bars a loop is, as a share', () => {
    expect(offsetOf(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 * 1.05 }))).toBeCloseTo(0.05, 10)
    expect(offsetOf(timing({ bpm: 180, bars: 4, seconds: fourBarsAt90 }))).toBeCloseTo(1, 10)
    expect(offsetOf(timing({ bpm: 90, bars: 4, seconds: fourBarsAt90 }))).toBe(0)
  })
})
