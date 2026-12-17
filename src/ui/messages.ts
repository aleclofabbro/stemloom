// What the interface says about every named outcome: one sentence per case,
// matched exhaustively, so a new case cannot go unexplained.

import type { RequestError } from '../app/generate.ts'
import type { SkipReason } from '../app/importFiles.ts'
import type { ProjectFileProblem } from '../adapters/storage/projectFile.ts'
import type { LeftOutLoop } from '../adapters/audio/gridRenderer.ts'
import type { BriefProblem } from '../domain/brief.ts'
import type { ComposeProblem, FragmentSupply } from '../domain/compose.ts'
import type { SongRenderSource } from '../domain/fragment.ts'
import type { StemVariant } from '../domain/generation.ts'
import type { Grid, GridEditProblem, PlayedSection } from '../domain/grid.ts'
import { keyName } from '../domain/key.ts'
import { gainDbOf, keepsFormants, shiftOf, strainsOf, type LoopFit, type UnplayableReason } from '../domain/renderPlan.ts'
import type { LeftJoint, RenderProblem } from '../domain/songRender.ts'
import { offsetOf, type OwnTiming, type Timing } from '../domain/timing.ts'
import type { TimingFix } from '../domain/timingFixes.ts'
import type { TimeFeel } from '../domain/tweak.ts'
import { formatBpm, formatClock, formatGain, formatOffset, formatRate, formatSeconds, formatSemitones } from './format.ts'

export type Explanation = { readonly title: string; readonly detail: string | undefined }

export const explainRequestError = (error: RequestError): Explanation => {
  switch (error.type) {
    case 'missing_key':
      return { title: 'No API key', detail: 'Enter an ElevenLabs API key to generate.' }
    case 'invalid_key':
      return { title: 'The API key was refused', detail: `${error.message} Check the key and its permissions.` }
    case 'bad_prompt':
      return {
        title: 'The prompt was refused',
        detail: error.suggestion === undefined ? error.message : `${error.message} Suggestion: ${error.suggestion}`,
      }
    case 'quota_exhausted':
      return { title: 'Out of credits', detail: `${error.message} Wait for the credits to renew, or raise the key's limit.` }
    case 'rate_limited':
      return { title: 'Too many requests', detail: `${error.message} Try again in a little while.` }
    case 'not_available_on_plan':
      return { title: 'Not available on this plan', detail: error.message }
    case 'invalid_request':
      return { title: 'The request was not valid', detail: error.message }
    case 'service_unavailable':
      return { title: 'ElevenLabs is unavailable', detail: `${error.message} Try again later.` }
    case 'network':
      return { title: 'Network error', detail: `${error.message} Check the connection.` }
    case 'unexpected_response':
      return { title: 'Unexpected reply', detail: error.message }
    case 'unusable_audio':
      return { title: 'The audio could not be used', detail: error.message }
  }
}

export const explainBriefProblem = (problem: BriefProblem): string => {
  switch (problem.type) {
    case 'nothing_described':
      return 'Describe the music first.'
    case 'missing_tempo':
      return 'Give the tempo: it turns the bars into seconds.'
    case 'tempo_out_of_range':
      return `Tempo goes from ${String(problem.min)} to ${String(problem.max)} BPM.`
    case 'section_bars_out_of_range':
      return `A section lasts 8 to 30 s: ${String(problem.minBars)} to ${String(problem.maxBars)} bars at this tempo.`
    case 'missing_language':
      return 'Say which language the vocals sing in.'
    case 'missing_lyrics':
      return 'Write the lyrics for the vocals.'
    case 'bars_not_whole':
      return 'Bars are a whole number, 1 or more.'
    case 'loop_too_long':
      return `A loop lasts at most 30 s: ${String(problem.maxBars)} bars at this tempo.`
  }
}

export const explainSkip = (reason: SkipReason): string => {
  switch (reason.type) {
    case 'not_mp3_or_wav':
      return 'not an MP3 or WAV file'
    case 'silent':
      return 'silent'
    case 'undecodable':
      return 'the browser could not decode it'
    case 'already_in_library':
      return `already in the library as “${reason.name}”`
  }
}

export const explainProjectFileProblem = (problem: ProjectFileProblem): string => {
  switch (problem.type) {
    case 'not_a_zip':
      return 'This is not a stemloom project file (not a zip).'
    case 'missing_facts':
      return 'This zip holds no stemloom project.'
    case 'unreadable_facts':
      return `The project history is unreadable: ${problem.message}`
    case 'unsupported_format':
      return `Unsupported project file. ${problem.message}`
    case 'invalid_fact':
      return `The project history is damaged at ${problem.at}: expected ${problem.expected}.`
    case 'missing_audio':
      return `The project file lacks the audio ${problem.audioId}.`
  }
}

export const explainGridEditProblem = (problem: GridEditProblem): string => {
  switch (problem.type) {
    case 'invalid_section_params':
    case 'invalid_track_volume':
    case 'invalid_section_repeat':
    case 'invalid_section_index':
    case 'invalid_tweak':
      return problem.message
    case 'cell_empty':
      return 'That cell is empty: nothing to tweak.'
    case 'path_not_found':
    case 'track_not_found':
    case 'section_not_found':
      return 'That part of the song is no longer there.'
    case 'duplicate_id':
      return 'That track or section already exists.'
  }
}

/** Why a cell plays nothing, and what to do about it. */
export const explainUnplayable = (reason: UnplayableReason): Explanation => {
  switch (reason.type) {
    case 'fragment_missing':
      return { title: 'Fragment missing', detail: 'It is no longer in the library. Clear the cell or drop another loop.' }
    case 'tempo_unknown':
      return { title: 'Tempo unknown', detail: 'Set the BPM of this fragment in the library.' }
    case 'not_a_loop':
      return {
        title: 'Tempo unknown',
        detail: `${formatSeconds(reason.seconds)} is no loop's length: its tempo cannot be read from it. Set its BPM in the library, and it plays once per bar or more.`,
      }
    case 'nested_empty':
      return { title: 'Nothing to play yet', detail: 'Open the section and add loops to it.' }
  }
}

// A loop at its own tempo plays at ×1.00: not worth a figure, nor a sentence.
const rateTolerance = 0.005

/** True when the loop plays at a speed that is not its own. */
export const isRestretched = (fit: LoopFit): boolean => Math.abs(fit.rate - 1) >= rateTolerance

/**
 * The figures under a loop, in words: how long a pass is, how fast it plays,
 * how far it is transposed, what its cell and clip change, what was guessed.
 */
export const explainFit = (fit: LoopFit): string =>
  [
    `One pass lasts ${String(fit.periodBars)} ${fit.periodBars === 1 ? 'bar' : 'bars'} of this section (${formatClock(fit.periodSeconds)}).`,
    isRestretched(fit) ? `${formatRate(fit.rate)}: its speed here, the section tempo over its own.` : undefined,
    explainTransposition(fit),
    explainGain(fit),
    explainStrain(fit),
    explainGuessedTempo(fit),
  ]
    .filter((sentence) => sentence !== undefined)
    .join(' ')

/** How a loop's length agrees with its bars, in a word or two: amber when it does not and nothing was done. */
export type TimingMark = { readonly text: string; readonly tone: 'quiet' | 'flag' }

/** The mark of a loop off its bars, in its cell and its row; none when it lasts them, or has none to be off. */
export const timingMark = (timing: Timing | OwnTiming): TimingMark | undefined => {
  switch (timing.type) {
    case 'conformed':
      return timing.conform === 'stretch'
        ? { text: `↔ ${formatOffset(offsetOf(timing))}`, tone: 'quiet' }
        : { text: `${formatOffset(offsetOf(timing))} kept`, tone: 'flag' }
    case 'loose':
      return { text: `${formatOffset(offsetOf(timing))} off`, tone: 'flag' }
    case 'exact':
    case 'guessed':
    case 'untimed':
    case 'unanchored':
      return undefined
  }
}

/** A loop off its bars, in words: by how much, and what was done about it. */
export const explainTiming = (timing: Timing | OwnTiming): string | undefined => {
  const mark = timingMark(timing)
  switch (timing.type) {
    case 'conformed': {
      const off = `${mark?.text ?? ''}: ${lengthAgainstBars(timing)} its ${barsText(timing.bars)} at ${formatBpm(timing.bpm)} BPM,`
      if (timing.conform === 'stretch') return `${off} stretched to last them exactly.`
      return `${off} kept as cut: ${timing.ratio > 1 ? 'what overruns them is cut off' : 'its end is left silent'}.`
    }
    case 'loose':
      return `${mark?.text ?? ''}: at ${formatBpm(timing.bpm)} BPM it lasts ${formatBars(timing.barsRead)} bars, not ${String(timing.bars)}. Too far off to stretch: its tempo or its bars may be wrong.`
    case 'exact':
    case 'guessed':
    case 'untimed':
    case 'unanchored':
      return undefined
  }
}

/** In a cell: a loop off its bars, and where to do something about it. */
export const explainTimingInCell = (timing: Timing): string | undefined => {
  const explained = explainTiming(timing)
  return explained === undefined ? undefined : `${explained} Its row in the library has the choices.`
}

/** What a fix of a loop's timing does, on its button. */
export const timingFixLabel = (fix: TimingFix): string => {
  switch (fix.type) {
    case 'stretch':
      return 'Stretch to its bars'
    case 'keep':
      return 'Keep as cut'
    case 'bpm_from_bars':
      return `${formatBpm(fix.bpm)} BPM, from its bars`
    case 'correct_bpm':
      return `${fix.correction === 'halve' ? '÷2' : '×2'}: ${formatBpm(fix.bpm)} BPM`
    case 'declare_bars':
      return `It lasts ${barsText(fix.bars)}`
  }
}

const lengthAgainstBars = ({ ratio }: { readonly ratio: number }): string =>
  `${String(Math.abs(Math.round((ratio - 1) * 100)))} % ${ratio > 1 ? 'longer' : 'shorter'} than`

const barsText = (bars: number): string => `${String(bars)} ${bars === 1 ? 'bar' : 'bars'}`

// "4.2": bars read from a length, to a tenth.
const formatBars = (bars: number): string => String(Math.round(bars * 10) / 10)

const explainGuessedTempo = ({ tempo }: LoopFit): string | undefined => {
  switch (tempo.type) {
    case 'declared':
      return undefined
    case 'estimated':
      return `~${formatBpm(tempo.bpm)} BPM: its tempo is an estimate. Set the BPM in the library to fix it.`
    case 'estimated_from_duration':
      return `~${formatBpm(tempo.bpm)} BPM: its tempo is a guess from its length, as ${String(tempo.bars)} ${tempo.bars === 1 ? 'bar' : 'bars'}. Set the BPM in the library to fix it.`
  }
}

// Past the comfortable it still plays: said, in amber, not refused.
const explainStrain = (fit: LoopFit): string | undefined => {
  const strains = strainsOf(fit)
  if (strains.length === 0) return undefined
  const parts = strains.map((strain) =>
    strain === 'stretched_far' ? 'stretched this far its attacks smear' : 'moved this far its sound changes colour',
  )
  return `In amber: ${parts.join(', and ')}. A loop nearer the section's tempo and key fits it better.`
}

const explainTransposition = (fit: LoopFit): string | undefined => {
  const { transposition } = fit
  const byCell = fit.performance?.semitones ?? 0
  const more = byCell === 0 ? '' : ` ${formatSemitones(byCell)} of them by this cell.`
  const formants = keepsFormants(fit) && shiftOf(fit) !== 0 ? ' Its formants are kept: a voice stays the same voice.' : ''
  switch (transposition.type) {
    case 'transpose':
      return shiftOf(fit) === 0 ? undefined : `${formatSemitones(shiftOf(fit))}: semitones it is moved by, to the section key.${more}${formants}`
    case 'keep_original':
      // Drums have no notes to move, and in a section without a key nothing is transposed: no need to say it on every cell.
      return [
        transposition.reason === 'loop_key_unknown' ? 'key?: not transposed, because its key is unknown. Set it in the library.' : undefined,
        transposition.reason === 'kept_by_cell' ? 'Kept in its own key by this cell.' : undefined,
        byCell === 0 ? undefined : `${formatSemitones(byCell)}: semitones this cell moves it by.${formants}`,
      ]
        .filter((sentence) => sentence !== undefined)
        .join(' ') || undefined
  }
}

const explainGain = (fit: LoopFit): string | undefined => {
  const gainDb = gainDbOf(fit)
  return gainDb === 0 ? undefined : `${formatGain(gainDb)}: louder or softer here, by its clip and this cell.`
}

/** What a cell's time does to its loop, in a sentence; nothing at normal time. */
export const explainTimeFeel = (time: TimeFeel): string | undefined => {
  switch (time) {
    case 'normal':
      return undefined
    case 'half':
      return '½ time: this cell plays it half as fast, over twice the bars.'
    case 'double':
      return '2× time: this cell plays it twice as fast, over half the bars.'
  }
}

/** The mark of a cell's time in its line; none at normal time. */
export const timeFeelMark = (time: TimeFeel): string | undefined => {
  switch (time) {
    case 'normal':
      return undefined
    case 'half':
      return '½ time'
    case 'double':
      return '2× time'
  }
}

export const explainLeftOut = (loops: readonly LeftOutLoop[]): string => {
  const names = loops.map(({ name, reason }) => `${name} (${reason === 'missing' ? 'audio missing' : 'cannot be decoded'})`)
  return `Left out: ${names.join(', ')}.`
}

type ComposeProblemInput = { readonly problem: ComposeProblem; readonly libraryIsEmpty: boolean }

export const explainComposeProblem = ({ problem, libraryIsEmpty }: ComposeProblemInput): string => {
  switch (problem.type) {
    case 'no_matching_fragments':
      return libraryIsEmpty
        ? 'The library is empty: import loops, generate some, or start from the demo loops.'
        : 'No fragment matches these filters: widen the genre, tempo, key or tags.'
    case 'no_matching_loops':
      return `None of the ${String(problem.fragments)} ${problem.fragments === 1 ? 'fragment' : 'fragments'} these filters keep is a loop: a song is made of loops.`
    case 'complexity_out_of_range':
      return `${capitalized(problem.field)} goes from ${String(problem.min)} to ${String(problem.max)}.`
  }
}

/** What to say after a composition, if anything. */
export const explainSupply = (supply: FragmentSupply): string | undefined => {
  switch (supply.type) {
    case 'enough':
      return undefined
    case 'repeated':
      return `Only ${String(supply.fragments)} ${supply.fragments === 1 ? 'fragment matches' : 'fragments match'} for ${String(supply.loopCells)} loop cells: some play more than once.`
  }
}

/** What to say after the first song was composed from the demo pack: what it is made of, and what to try next. */
export const explainDemoStart = (grid: Grid): string =>
  `${String(grid.tracks.length)} tracks × ${String(grid.sections.length)} sections, composed at random from demo loops made in this browser. Press Play, or Reshuffle for another.`

/** Why the grid in view cannot be rendered by the model, and what would change that. */
export const explainRenderProblem = (problem: RenderProblem): string => {
  switch (problem.type) {
    case 'no_joints':
      return 'This needs at least two sections: the model is asked for a transition where one meets the next.'
    case 'no_room_for_transitions':
      return `No joint has room for a transition: each takes ${String(problem.transitionSeconds)} s, half from the end of a section and half from the start of the next. Make the sections longer.`
    case 'song_too_long':
      return `The model plays ${formatClock(problem.maxSeconds)} at most. Render a shorter song, or a nested section on its own.`
  }
}

/** The joints that stay as the mix has them, and why. */
export const explainLeftJoints = (left: readonly LeftJoint[]): string | undefined => {
  if (left.length === 0) return undefined
  const overLimit = left.filter(({ reason }) => reason === 'over_limit').length
  const noRoom = left.length - overLimit
  const reasons = [
    overLimit === 0 ? undefined : `${countOf(overLimit, 'joint')} past the 30 chunks a plan can hold (the joints where tempo, key or genre change went first)`,
    noRoom === 0 ? undefined : `${countOf(noRoom, 'joint')} too close to another, or to an end of the song, for a 3 s transition`,
  ].filter((reason) => reason !== undefined)
  const where = left.map(({ before, after, atMs }) => `${before} → ${after} at ${formatClock(atMs / 1000)}`)
  return `Left as in the mix: ${reasons.join('; ')}. ${where.slice(0, 4).join(', ')}${where.length > 4 ? `, and ${String(where.length - 4)} more` : ''}.`
}

const rendererNames = { elevenmusic: 'ElevenMusic', preview: 'the free preview (the mix, faded at the joints: not ElevenMusic)' } as const

/** Where a rendered song comes from, in a sentence: the grid, the renderer, when, and what to ask for it again. */
export const explainRenderSource = ({ source, at }: { readonly source: SongRenderSource; readonly at: string }): string =>
  `Rendered from ${source.from} by ${rendererNames[source.renderer]} on ${formatMoment(at)}, with ${countOf(source.transitions, 'transition')}; seed ${String(source.seed)}`

const formatMoment = (iso: string): string => {
  const date = new Date(iso)
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

const countOf = (count: number, word: string): string => `${String(count)} ${word}${count === 1 ? '' : 's'}`

const capitalized = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)

type StemsOutcomeInput = {
  readonly variant: StemVariant
  readonly kept: readonly string[]
  readonly silent: readonly string[]
}

/** What came back from a split, in a sentence. */
export const explainStemsKept = ({ kept }: Pick<StemsOutcomeInput, 'kept'>): string =>
  kept.length === 0 ? 'No stem came back with sound.' : `Added to the library: ${kept.join(', ')}.`

/** The stems that came back silent and were left out; undefined when none was. */
export const explainSilentStems = ({ variant, kept, silent }: StemsOutcomeInput): string | undefined => {
  if (silent.length === 0) return undefined
  if (variant === 'two_stems_v1' && silent.includes('vocals') && kept.length > 0)
    return 'The vocals came back silent and were left out: this has no vocals, so the instrumental is nearly the same as the original. Six parts split it further.'
  return `Left out, because they came back silent: ${silent.join(', ')}. This music has none of ${silent.length === 1 ? 'that part' : 'those parts'}.`
}

/** A failed split, with what six parts need when the plan lacks them. */
export const stemsRequestError = ({ error, variant }: { readonly error: RequestError; readonly variant: StemVariant }): RequestError =>
  error.type === 'not_available_on_plan' && variant === 'six_stems_v1'
    ? { ...error, message: `${error.message} Six parts are not on the plan of this key; Vocals + instrumental is.` }
    : error

type NestedContextInput = {
  /** The section whose cell holds the grid in view. */
  readonly enclosing: Pick<PlayedSection, 'name' | 'bars' | 'tempo' | 'key'>
  /** The bars of the grid in view, every pass of its sections. */
  readonly bars: number
}

/** Inside a nested section, what it is fitted to out there: tempo, key and length, and what is cut. */
export const explainNestedContext = ({ enclosing, bars }: NestedContextInput): string => {
  const key = enclosing.key.type === 'declared' ? ` in ${keyName(enclosing.key.key)}` : ''
  const fitted = `Plays as one loop in ${enclosing.name}, at ${formatBpm(enclosing.tempo.bpm)} BPM${key}: its own tempo and key are fitted to those.`
  if (bars <= enclosing.bars) return fitted
  return `${fitted} Its ${countOf(bars, 'bar')} are longer than the ${countOf(enclosing.bars, 'bar')} of the cell: only the first ${String(enclosing.bars)} play there.`
}
