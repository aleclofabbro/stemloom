// The guided brief: a few fields the user fills in, and what they become, the
// request for the generator (with the long English prompt it wants) and the
// metadata the new fragment is declared with. Nothing is guessed: what the
// brief does not say stays unknown; a genre is one its style or description names.

import { barsToSeconds, commonTime, type Meter } from './bars.ts'
import type { FragmentMetadata } from './fragment.ts'
import { declaredGenreIn } from './genre.ts'
import { loopDurationSeconds, type ComposeSectionRequest, type GenerateLoopRequest } from './generation.ts'
import { sectionLimits } from './grid.ts'
import { keySpokenName, type MusicalKey } from './key.ts'
import { declared, declaredIfAny, unknown } from './known.ts'
import { failed, ok, type Result } from './result.ts'

export type Voice =
  | { readonly type: 'instrumental' }
  | { readonly type: 'vocals'; readonly language: string; readonly lyrics: string }

export type SectionBrief = {
  readonly style: string
  readonly instruments: string
  readonly mood: string
  /** It turns the bars into seconds: a section without one is refused, the prompt can do without. */
  readonly bpm: number | undefined
  readonly key: MusicalKey | undefined
  /** Asked in bars, like a loop and like the grid: the seconds follow from the tempo. */
  readonly bars: number
  readonly voice: Voice
}

export type LoopBrief = {
  /** What the loop sounds like: "tight boom-bap drums, dry". */
  readonly description: string
  /** A loop needs a tempo: it is what turns bars into seconds. Undefined when not given. */
  readonly bpm: number | undefined
  readonly key: MusicalKey | undefined
  readonly bars: number
}

/** Short sections: enough to loop, cheap to try. */
export const sectionBriefSeconds = { min: 8, max: 30 } as const

const briefBpm = sectionLimits.bpm

export type BriefProblem =
  | { readonly type: 'nothing_described' }
  /** No tempo: the bars cannot be turned into seconds. */
  | { readonly type: 'missing_tempo' }
  | { readonly type: 'tempo_out_of_range'; readonly min: number; readonly max: number }
  /** The bars last too little or too long for a section, at this tempo: these many fit. */
  | { readonly type: 'section_bars_out_of_range'; readonly minBars: number; readonly maxBars: number }
  | { readonly type: 'missing_language' }
  | { readonly type: 'missing_lyrics' }
  | { readonly type: 'bars_not_whole' }
  /** The bars last longer than a generated loop can, at this tempo. */
  | { readonly type: 'loop_too_long'; readonly maxBars: number }

/** What a valid brief turns into: the request to send, and the fragment it will make. */
export type GenerationPlan<R> = {
  readonly request: R
  readonly name: string
  readonly metadata: FragmentMetadata
}

export type PlanOutcome<R> = Result<GenerationPlan<R>, readonly BriefProblem[]>

export const planSection = (brief: SectionBrief): PlanOutcome<ComposeSectionRequest> => {
  const problems = sectionProblems(brief)
  const { bpm } = brief
  if (problems.length > 0 || bpm === undefined) return failed(problems)
  return ok({
    request: {
      prompt: writeSectionPrompt(brief),
      durationMs: Math.round(barsToSeconds({ bars: brief.bars, tempo: { bpm } }) * 1000),
      instrumental: brief.voice.type === 'instrumental',
    },
    name: shortName({ fields: [brief.style, brief.instruments, brief.mood], fallback: 'Section' }),
    metadata: declaredMetadata({ bpm, key: brief.key, bars: brief.bars, meter: undefined, genreText: brief.style }),
  })
}

/** How long the section asked for lasts, when its tempo is given. */
export const sectionBriefSecondsOf = ({ bars, bpm }: Pick<SectionBrief, 'bars' | 'bpm'>): number | undefined =>
  bpm === undefined || !isWithin(bpm, briefBpm) ? undefined : barsToSeconds({ bars, tempo: { bpm } })

export const planLoop = (brief: LoopBrief): PlanOutcome<GenerateLoopRequest> => {
  const problems = loopProblems(brief)
  const { bpm } = brief
  if (problems.length > 0 || bpm === undefined) return failed(problems)
  return ok({
    request: {
      description: writeLoopDescription({ ...brief, bpm }),
      durationSeconds: loopSecondsOf({ bars: brief.bars, bpm }),
      promptInfluence: loopPromptInfluence,
    },
    name: shortName({ fields: [brief.description], fallback: 'Loop' }),
    metadata: declaredMetadata({ bpm, key: brief.key, bars: brief.bars, meter: commonTime, genreText: brief.description }),
  })
}

// --- prompts ---------------------------------------------------------------------------------

/**
 * The long prompt the music model wants, in English, from the fields of the
 * brief: "An instrumental lo-fi hip hop section at 90 BPM in A minor.
 * Instruments: … Mood: … Keep a steady groove …". The ending asks for a
 * section that loops: it will be repeated on the grid.
 */
export const writeSectionPrompt = ({ style, instruments, mood, bpm, key, voice }: SectionBrief): string =>
  [
    `${sectionOpening({ style, voice })}${tempoAndKey({ bpm, key })}.`,
    sentence('Instruments', instruments),
    sentence('Mood', mood),
    'Keep a steady groove that loops cleanly: no intro, no fade-out, no ending.',
    voice.type === 'vocals' ? vocalsLines(voice) : '',
  ]
    .filter((part) => part !== '')
    .join(' ')

/** The Sound Effects description: what it sounds like, then tempo, bars and key spelled out. */
export const writeLoopDescription = ({ description, bpm, key, bars }: LoopBrief & { readonly bpm: number }): string =>
  `${withoutFinalStop(description.trim())}. ${String(bpm)} BPM, ${String(bars)} ${bars === 1 ? 'bar' : 'bars'} of 4/4` +
  `${key === undefined ? '' : `, in ${keySpokenName(key)}`}. Seamless loop.`

const sectionOpening = ({ style, voice }: Pick<SectionBrief, 'style' | 'voice'>): string => {
  const genre = style.trim() === '' ? 'music' : withoutFinalStop(style.trim())
  return voice.type === 'instrumental' ? `An instrumental ${genre} section` : `A ${genre} section with vocals`
}

const tempoAndKey = ({ bpm, key }: Pick<SectionBrief, 'bpm' | 'key'>): string =>
  `${bpm === undefined ? '' : ` at ${String(bpm)} BPM`}${key === undefined ? '' : ` in ${keySpokenName(key)}`}`

const sentence = (label: string, text: string): string =>
  text.trim() === '' ? '' : `${label}: ${withoutFinalStop(text.trim())}.`

const vocalsLines = ({ language, lyrics }: Extract<Voice, { readonly type: 'vocals' }>): string =>
  `Vocals sung in ${language.trim()}, with exactly these lyrics:\n${lyrics.trim()}`

const withoutFinalStop = (text: string): string => text.replace(/[.\s]+$/, '')

// --- problems --------------------------------------------------------------------------------

const sectionProblems = (brief: SectionBrief): readonly BriefProblem[] => {
  const tempo = tempoProblems(brief.bpm)
  const bars = Number.isInteger(brief.bars) && brief.bars >= 1 ? [] : [{ type: 'bars_not_whole' } as const]
  const seconds = sectionBriefSecondsOf(brief)
  const length =
    tempo.length > 0 || bars.length > 0 || seconds === undefined || isWithin(seconds, sectionBriefSeconds)
      ? []
      : [sectionBarsProblem(brief.bpm ?? Number.NaN)]
  return [
    ...([brief.style, brief.instruments, brief.mood].every(isBlank) ? [{ type: 'nothing_described' } as const] : []),
    ...tempo,
    ...bars,
    ...length,
    ...(brief.voice.type === 'vocals' ? vocalsProblems(brief.voice) : []),
  ]
}

// The whole bars of this tempo that last from 8 to 30 s.
const sectionBarsProblem = (bpm: number): BriefProblem => {
  const bar = barsToSeconds({ bars: 1, tempo: { bpm } })
  return {
    type: 'section_bars_out_of_range',
    minBars: Math.ceil(sectionBriefSeconds.min / bar),
    maxBars: Math.floor(sectionBriefSeconds.max / bar),
  }
}

const vocalsProblems = ({ language, lyrics }: Extract<Voice, { readonly type: 'vocals' }>): readonly BriefProblem[] => [
  ...(isBlank(language) ? [{ type: 'missing_language' } as const] : []),
  ...(isBlank(lyrics) ? [{ type: 'missing_lyrics' } as const] : []),
]

const loopProblems = (brief: LoopBrief): readonly BriefProblem[] => {
  const { bpm } = brief
  const tempo = tempoProblems(bpm)
  const bars = Number.isInteger(brief.bars) && brief.bars >= 1 ? [] : [{ type: 'bars_not_whole' } as const]
  const tooLong =
    bpm !== undefined &&
    tempo.length === 0 &&
    bars.length === 0 &&
    barsToSeconds({ bars: brief.bars, tempo: { bpm } }) > loopDurationSeconds.max
  const length = tooLong ? [{ type: 'loop_too_long', maxBars: maxLoopBars(bpm) } as const] : []
  return [...(isBlank(brief.description) ? [{ type: 'nothing_described' } as const] : []), ...tempo, ...bars, ...length]
}

const tempoProblems = (bpm: number | undefined): readonly BriefProblem[] => {
  if (bpm === undefined) return [{ type: 'missing_tempo' }]
  return isWithin(bpm, briefBpm) ? [] : [{ type: 'tempo_out_of_range', min: briefBpm.min, max: briefBpm.max }]
}

const maxLoopBars = (bpm: number): number =>
  Math.floor(loopDurationSeconds.max / barsToSeconds({ bars: 1, tempo: { bpm } }))

// --- what the fragment is declared with ---------------------------------------------------------

// Sound Effects follows the description fairly literally at this value: tempo and bars are in it.
const loopPromptInfluence = 0.5

// Hundredths of a second: precise enough for the tempo (under 1 ms per bar at 90 BPM).
const loopSecondsOf = ({ bars, bpm }: { readonly bars: number; readonly bpm: number }): number =>
  Math.round(barsToSeconds({ bars, tempo: { bpm } }) * 100) / 100

type DeclaredInput = {
  readonly bpm: number
  readonly key: MusicalKey | undefined
  readonly bars: number
  /** Said in the request: the loop description asks for bars of 4/4, the section prompt names no meter. */
  readonly meter: Meter | undefined
  /** The field a genre is read from: the style of a section, the description of a loop. */
  readonly genreText: string
}

const declaredMetadata = ({ bpm, key, bars, meter, genreText }: DeclaredInput): FragmentMetadata => {
  const by = 'brief'
  return {
    bpm: declared({ value: bpm, by }),
    bars: declared({ value: bars, by }),
    meter: declaredIfAny({ value: meter, by }),
    key: declaredIfAny({ value: key, by }),
    instrument: unknown,
    genre: declaredGenreIn({ text: genreText, by }),
    conform: 'stretch',
  }
}

const nameLength = 40

/** The first field that says something, cut to a list-friendly length. */
type ShortNameInput = { readonly fields: readonly string[]; readonly fallback: string }

const shortName = ({ fields, fallback }: ShortNameInput): string => {
  const text = fields.map((field) => field.trim()).find((field) => field !== '') ?? fallback
  const capitalized = text.charAt(0).toUpperCase() + text.slice(1)
  return capitalized.length <= nameLength ? capitalized : `${capitalized.slice(0, nameLength - 1).trimEnd()}…`
}

const isBlank = (text: string): boolean => text.trim() === ''

const isWithin = (value: number, range: { readonly min: number; readonly max: number }): boolean =>
  Number.isFinite(value) && value >= range.min && value <= range.max
