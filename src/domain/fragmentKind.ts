// What a fragment is, for finding it and for composing with it: a loop, a
// one-shot too short for a bar, or something long, a section or a whole song.
// Read from its length and its timing every time, never stored: a tempo or
// bars declared later change it.

import { barsToSeconds, type Tempo } from './bars.ts'
import { estimateBpmFromDuration, loopBarCounts } from './bpm.ts'
import type { Fragment } from './fragment.ts'
import { ownTimingOf, type OwnTiming } from './timing.ts'

export type FragmentKind = 'loop' | 'one_shot' | 'long'

export const fragmentKinds: readonly FragmentKind[] = ['loop', 'one_shot', 'long']

/**
 * A rendered song is long, whatever its length. Otherwise the bars it lasts
 * at its own tempo; with none known, the bars it lasts at 120 BPM, where a
 * loop of unknown tempo is read most often. Within half an octave of a loop's
 * bar counts, 1 to 16, it is a loop.
 */
export const kindOf = ({ origin, metadata, audio }: Fragment): FragmentKind => {
  if (origin.type === 'rendered_song') return 'long'
  return kindOfTiming({ timing: ownTimingOf({ metadata, audibleSeconds: audio.audibleSeconds }), audibleSeconds: audio.audibleSeconds })
}

// --- one level down ------------------------------------------------------------------------

/** The tempo a fragment of unknown tempo and bars is read at, to tell a loop from what is not one. */
const referenceTempo: Tempo = { bpm: 120 }

const halfAnOctave = Math.SQRT2

const shortestLoopBars = Math.min(...loopBarCounts) / halfAnOctave

const longestLoopBars = Math.max(...loopBarCounts) * halfAnOctave

type KindOfTimingInput = { readonly timing: OwnTiming; readonly audibleSeconds: number }

const kindOfTiming = ({ timing, audibleSeconds }: KindOfTimingInput): FragmentKind => {
  switch (timing.type) {
    case 'untimed':
      return timing.reason === 'too_long' ? 'long' : 'one_shot'
    case 'unanchored':
      return kindOfLength(audibleSeconds)
    case 'exact':
    case 'conformed':
      return kindOfBars(timing.bars)
    case 'loose':
      return kindOfBars(timing.barsRead)
  }
}

const kindOfBars = (bars: number): FragmentKind => {
  if (bars < shortestLoopBars) return 'one_shot'
  return bars > longestLoopBars ? 'long' : 'loop'
}

const kindOfLength = (audibleSeconds: number): FragmentKind => {
  if (estimateBpmFromDuration({ audibleSeconds, sectionTempo: referenceTempo }) !== undefined) return 'loop'
  return audibleSeconds < barsToSeconds({ bars: 1, tempo: referenceTempo }) ? 'one_shot' : 'long'
}
