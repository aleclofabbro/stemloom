import { describe, expect, it } from 'vitest'
import { barsToSeconds } from './bars.ts'
import { describedWith, unknownMetadata, type Conform, type Fragment } from './fragment.ts'
import { declared, unknown } from './known.ts'
import { ownTimingOf } from './timing.ts'
import { timingFixesOf, timingFixPatch, type TimingFix } from './timingFixes.ts'

const fourBarsAt90 = barsToSeconds({ bars: 4, tempo: { bpm: 90 } })

type LoopInput = { readonly seconds: number; readonly bpm?: number; readonly bars?: number; readonly conform?: Conform }

const loop = ({ seconds, bpm, bars, conform = 'stretch' }: LoopInput): Pick<Fragment, 'metadata' | 'audio'> => ({
  audio: { id: 'a', format: 'wav', audibleSeconds: seconds },
  metadata: {
    ...unknownMetadata,
    bpm: bpm === undefined ? unknown : declared({ value: bpm, by: 'file_name' }),
    bars: bars === undefined ? unknown : declared({ value: bars, by: 'file_name' }),
    conform,
  },
})

const types = (fixes: readonly TimingFix[]) => fixes.map(({ type }) => type)

const afterFix = ({ fragment, fix }: { readonly fragment: Pick<Fragment, 'metadata' | 'audio'>; readonly fix: TimingFix }) =>
  ownTimingOf({
    metadata: describedWith({ metadata: fragment.metadata, patch: timingFixPatch({ fragment, fix }) }),
    audibleSeconds: fragment.audio.audibleSeconds,
  })

describe('timingFixesOf', () => {
  it('offers to keep a conformed loop as cut, or to stretch one kept, and the tempo its bars give it', () => {
    const stretched = loop({ seconds: fourBarsAt90 * 1.05, bpm: 90, bars: 4 })
    expect(types(timingFixesOf(stretched))).toEqual(['keep', 'bpm_from_bars'])
    expect(types(timingFixesOf({ ...stretched, metadata: { ...stretched.metadata, conform: 'keep' } }))).toEqual([
      'stretch',
      'bpm_from_bars',
    ])
    const [, fromBars] = timingFixesOf(stretched)
    expect(fromBars?.type === 'bpm_from_bars' && fromBars.bpm).toBeCloseTo(90 / 1.05, 10)
  })

  it('offers what would make a loose loop agree: a tempo declared at double time is halved', () => {
    // 4 bars at 90 declared as 4 bars at 180: halving fixes it, and so do its 8 bars or the tempo its bars give.
    const doubled = loop({ seconds: fourBarsAt90, bpm: 180, bars: 4 })
    const fixes = timingFixesOf(doubled)
    expect(fixes).toEqual([
      { type: 'correct_bpm', correction: 'halve', bpm: 90 },
      { type: 'declare_bars', bars: 8 },
      { type: 'bpm_from_bars', bpm: 90 },
    ])
    expect(fixes.map((fix) => afterFix({ fragment: doubled, fix }).type)).toEqual(['exact', 'exact', 'exact'])
  })

  it('offers to declare the bars of a tempo with none, so that it can be stretched to them', () => {
    const long = loop({ seconds: fourBarsAt90 * 1.05, bpm: 90 })
    expect(types(timingFixesOf(long))).toEqual(['declare_bars', 'bpm_from_bars'])
    expect(afterFix({ fragment: long, fix: { type: 'declare_bars', bars: 4 } })).toMatchObject({ type: 'conformed', bars: 4 })
  })

  it('offers to declare the tempo that bars alone give', () => {
    const fixes = timingFixesOf(loop({ seconds: fourBarsAt90, bars: 4 }))
    expect(types(fixes)).toEqual(['bpm_from_bars'])
    expect(fixes[0]?.type === 'bpm_from_bars' && fixes[0].bpm).toBeCloseTo(90, 10)
  })

  it('offers nothing when there is nothing to fix', () => {
    expect(timingFixesOf(loop({ seconds: fourBarsAt90, bpm: 90, bars: 4 }))).toEqual([])
    expect(timingFixesOf(loop({ seconds: fourBarsAt90 }))).toEqual([])
    expect(timingFixesOf(loop({ seconds: 0.2, bars: 1 }))).toEqual([])
  })
})

describe('timingFixPatch', () => {
  const fragment = loop({ seconds: fourBarsAt90 * 1.05, bpm: 90, bars: 4 })

  it('changes the choice to stretch, and nothing else', () => {
    expect(timingFixPatch({ fragment, fix: { type: 'keep' } })).toEqual({ conform: 'keep' })
  })

  it('declares a tempo as the user, leaving the declared bars as they are', () => {
    expect(timingFixPatch({ fragment, fix: { type: 'bpm_from_bars', bpm: 85.7 } })).toEqual({
      bpm: declared({ value: 85.7, by: 'user' }),
    })
  })

  it('declares bars as the user', () => {
    expect(timingFixPatch({ fragment, fix: { type: 'declare_bars', bars: 8 } })).toEqual({ bars: declared({ value: 8, by: 'user' }) })
  })
})
