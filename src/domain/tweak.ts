// How one cell plays its loop, and how a clip plays wherever it is put: a few
// turns on top of the fit to the section. A cell moves its loop by some
// semitones more, or keeps it in its own key; plays it at half or double
// time; makes it louder or softer. A clip has a level of its own, and can keep
// its formants when it is shifted (a voice that stays a voice). Nothing set is
// the loop as the section fits it.

import { failed, ok, type Result } from './result.ts'

/** Whether a loop moves to the key it plays in, or stays in its own. */
export type PitchFollow = 'follow' | 'keep'

/** Half time: the loop at half its speed, twice as long; double time: the opposite. */
export type TimeFeel = 'normal' | 'half' | 'double'

/** How one cell plays what it holds: a loop of the library, or a nested grid. */
export type LoopTweak = {
  /** Semitones more, up or down, on top of any move to the key. */
  readonly semitones: number
  readonly pitch: PitchFollow
  readonly time: TimeFeel
  /** Decibels more or less than the clip's own level. */
  readonly gainDb: number
}

export const noLoopTweak: LoopTweak = { semitones: 0, pitch: 'follow', time: 'normal', gainDb: 0 }

/** How a clip plays in every cell that holds it. */
export type ClipTweak = {
  /** Its level, in decibels: what a cell's gain adds to. */
  readonly gainDb: number
  /** Whether a shift in pitch keeps the colour of the voice or instrument. */
  readonly formants: boolean
}

export const noClipTweak: ClipTweak = { gainDb: 0, formants: false }

export const tweakLimits = {
  semitones: { min: -12, max: 12 },
  gainDb: { min: -24, max: 12 },
} as const

export const isNoLoopTweak = (tweak: LoopTweak): boolean =>
  tweak.semitones === noLoopTweak.semitones &&
  tweak.pitch === noLoopTweak.pitch &&
  tweak.time === noLoopTweak.time &&
  tweak.gainDb === noLoopTweak.gainDb

export const isNoClipTweak = (tweak: ClipTweak): boolean =>
  tweak.gainDb === noClipTweak.gainDb && tweak.formants === noClipTweak.formants

export type TweakProblem = { readonly type: 'invalid_tweak'; readonly message: string }

export const checkLoopTweak = (tweak: LoopTweak): Result<LoopTweak, TweakProblem> => {
  const { semitones } = tweakLimits
  if (!Number.isInteger(tweak.semitones) || tweak.semitones < semitones.min || tweak.semitones > semitones.max)
    return invalid(`Semitones go from ${String(semitones.min)} to +${String(semitones.max)}, in whole semitones.`)
  const gain = checkGain(tweak.gainDb)
  return gain.type === 'failed' ? gain : ok(tweak)
}

export const checkClipTweak = (tweak: ClipTweak): Result<ClipTweak, TweakProblem> => {
  const gain = checkGain(tweak.gainDb)
  return gain.type === 'failed' ? gain : ok(tweak)
}

const checkGain = (gainDb: number): Result<number, TweakProblem> => {
  const { gainDb: limits } = tweakLimits
  return Number.isFinite(gainDb) && gainDb >= limits.min && gainDb <= limits.max
    ? ok(gainDb)
    : invalid(`Gain goes from ${String(limits.min)} to +${String(limits.max)} dB.`)
}

const invalid = (message: string) => failed<TweakProblem>({ type: 'invalid_tweak', message })

// --- what a tweak does to a fit ---------------------------------------------------------------

/** How much faster than at normal time a loop plays: half time is half as fast. */
export const speedOf = (time: TimeFeel): number => {
  switch (time) {
    case 'normal':
      return 1
    case 'half':
      return 1 / 2
    case 'double':
      return 2
  }
}

/**
 * What a cell and its clip change on top of the fit, as the audio is made:
 * semitones more, a gain, and the formants kept. Undefined when they change
 * none of these.
 */
export type Performance = {
  readonly semitones: number
  /** In decibels: the clip's and the cell's, added. */
  readonly gainDb: number
  readonly formants: boolean
}

export type PerformanceInput = {
  /** None: the cell plays its loop as the section fits it. */
  readonly cell: LoopTweak | undefined
  /** None: the clip plays at its own level. A nested grid has none. */
  readonly clip: ClipTweak | undefined
}

export const performanceOf = ({ cell = noLoopTweak, clip = noClipTweak }: PerformanceInput): Performance | undefined => {
  const performance = { semitones: cell.semitones, gainDb: clip.gainDb + cell.gainDb, formants: clip.formants }
  return performance.semitones === 0 && performance.gainDb === 0 && !performance.formants ? undefined : performance
}
