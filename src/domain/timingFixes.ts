// What can be done about a fragment whose length does not agree with its tempo
// and its bars: stretch it to its bars or keep it as cut, take the tempo its
// bars give it, halve or double a tempo declared at the wrong time, declare the
// bars it lasts. Only what leaves it agreeing is offered.

import { commonTime, tempoOfBars } from './bars.ts'
import { correctBpm, declareBpm, type BpmCorrection } from './bpm.ts'
import { describedWith, fragmentBarLimits, tempoPatch, type Fragment, type MetadataPatch } from './fragment.ts'
import { declared, valueOf } from './known.ts'
import { ownTimingOf, type OwnTiming } from './timing.ts'

export type TimingFix =
  /** Stretched to last its declared bars exactly. */
  | { readonly type: 'stretch' }
  /** Played as cut: its tail cut off at its bars, or its end left silent. */
  | { readonly type: 'keep' }
  /** The tempo at which its bars last its length, declared. */
  | { readonly type: 'bpm_from_bars'; readonly bpm: number }
  /** Its tempo halved or doubled: a tempo declared at half or double time. */
  | { readonly type: 'correct_bpm'; readonly correction: BpmCorrection; readonly bpm: number }
  /** The bars it lasts at its tempo, declared. */
  | { readonly type: 'declare_bars'; readonly bars: number }

type FragmentTiming = Pick<Fragment, 'metadata' | 'audio'>

/** The fixes for a fragment's timing, the likeliest first; none when there is nothing to fix. */
export const timingFixesOf = (fragment: FragmentTiming): readonly TimingFix[] => {
  const timing = timingOfFragment(fragment)
  switch (timing.type) {
    case 'conformed':
      return [{ type: timing.conform === 'stretch' ? 'keep' : 'stretch' }, ...bpmFromBars({ fragment, bars: timing.bars })]
    case 'loose':
      return [
        ...[halving, doubling].flatMap((correction) => tempoCorrected({ fragment, correction })),
        ...barsDeclared({ fragment, bars: Math.round(timing.barsRead) }),
        ...bpmFromBars({ fragment, bars: timing.bars }),
      ].filter((fix) => agrees({ fragment, fix }))
    case 'exact':
      // Its tempo given by its bars alone: one press declares it.
      return fragment.metadata.bpm.type === 'declared' ? [] : bpmFromBars({ fragment, bars: timing.bars })
    case 'untimed':
    case 'unanchored':
      return []
  }
}

export type TimingFixPatchInput = { readonly fragment: FragmentTiming; readonly fix: TimingFix }

/** The description that applies a fix: one change, undone like any other. */
export const timingFixPatch = ({ fragment, fix }: TimingFixPatchInput): MetadataPatch => {
  switch (fix.type) {
    case 'stretch':
    case 'keep':
      return { conform: fix.type }
    case 'bpm_from_bars':
    case 'correct_bpm':
      return tempoPatch({ fragment, bpm: declared({ value: fix.bpm, by: 'user' }) })
    case 'declare_bars':
      return { bars: declared({ value: fix.bars, by: 'user' }) }
  }
}

// --- one level down ------------------------------------------------------------------------

const halving: BpmCorrection = 'halve'
const doubling: BpmCorrection = 'double'

const timingOfFragment = ({ metadata, audio }: FragmentTiming): OwnTiming =>
  ownTimingOf({ metadata, audibleSeconds: audio.audibleSeconds })

type BarsInput = { readonly fragment: FragmentTiming; readonly bars: number }

const bpmFromBars = ({ fragment: { metadata, audio }, bars }: BarsInput): readonly TimingFix[] => {
  const { bpm } = tempoOfBars({ bars, seconds: audio.audibleSeconds, meter: valueOf(metadata.meter) ?? commonTime })
  return declareBpm(bpm).type === 'ok' ? [{ type: 'bpm_from_bars', bpm }] : []
}

type CorrectionInput = { readonly fragment: FragmentTiming; readonly correction: BpmCorrection }

const tempoCorrected = ({ fragment, correction }: CorrectionInput): readonly TimingFix[] => {
  const corrected = correctBpm({ bpm: fragment.metadata.bpm, correction })
  const bpm = corrected.type === 'ok' ? valueOf(corrected.value) : undefined
  return bpm === undefined ? [] : [{ type: 'correct_bpm', correction, bpm }]
}

// Bars read and rounded, or estimated, are worth declaring: declared, they are what it is stretched to.
const barsDeclared = ({ fragment, bars }: BarsInput): readonly TimingFix[] => {
  const known = fragment.metadata.bars
  const already = known.type === 'declared' && known.value === bars
  return bars >= fragmentBarLimits.min && bars <= fragmentBarLimits.max && !already ? [{ type: 'declare_bars', bars }] : []
}

// Exact or conformed once applied: a fix that leaves it loose fixes nothing.
const agrees = ({ fragment, fix }: TimingFixPatchInput): boolean => {
  const metadata = describedWith({ metadata: fragment.metadata, patch: timingFixPatch({ fragment, fix }) })
  const { type } = timingOfFragment({ metadata, audio: fragment.audio })
  return type === 'exact' || type === 'conformed'
}
