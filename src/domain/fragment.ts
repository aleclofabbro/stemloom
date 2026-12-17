// The fragments of the library: every piece of audio the user can put in a
// cell, where it came from, and what is known of it.

import { wholeBarsIn, type Meter } from './bars.ts'
import type { AudioFormat } from './generation.ts'
import type { GeneratorDescription } from './generatorDescription.ts'
import type { Genre } from './genre.ts'
import type { MusicalKey } from './key.ts'
import { declared, inherited, unknown, valueOf, type Known } from './known.ts'
import { failed, ok, type Result } from './result.ts'
import type { TagName } from './tags.ts'
import type { ClipTweak } from './tweak.ts'

export type FragmentId = string

/** The audio bytes live apart from the facts, under this id. */
export type AudioId = string

export type AudioRef = {
  readonly id: AudioId
  readonly format: AudioFormat
  /** Length with the silence at the edges trimmed: what a loop is read from. */
  readonly audibleSeconds: number
}

export type FragmentOrigin =
  | { readonly type: 'imported'; readonly fileName: string }
  /** A Sound Effects loop, from its description. */
  | { readonly type: 'generated_loop'; readonly brief: string }
  /** A music section, from the long prompt written by the guided brief. */
  | { readonly type: 'generated_section'; readonly prompt: string }
  /** A loop of the demo pack, synthesised in the browser: a stand-in until real loops come in. */
  | { readonly type: 'demo' }
  | { readonly type: 'stem_of'; readonly parentId: FragmentId; readonly stemName: string }
  /** A grid played again from end to end by a song renderer; when is the fragment's `addedAt`. */
  | ({ readonly type: 'rendered_song' } & SongRenderSource)

/** Who played a song again: the ElevenMusic model, or the stand-in that only fades the joints of the mix. */
export type SongRenderer = 'elevenmusic' | 'preview'

/** Where a rendered song comes from. */
export type SongRenderSource = {
  /** The grid it was rendered from, as the breadcrumbs name it: "Song", or "Verse / Drums". */
  readonly from: string
  readonly renderer: SongRenderer
  /** Sent with the plan: the same grid and seed lean towards the same music, without a promise. */
  readonly seed: number
  /** How many joints between sections were given a transition. */
  readonly transitions: number
}

/** What is known of a fragment, each value with who declared or estimated it. */
export type FragmentMetadata = {
  readonly bpm: Known<number>
  /** Its length in bars of its meter, as declared; else read from its length at its tempo. */
  readonly bars: Known<number>
  /** Unknown is read as 4/4. */
  readonly meter: Known<Meter>
  readonly key: Known<MusicalKey>
  /** Instrument or stem: "bass", "drums", "vocals". */
  readonly instrument: Known<string>
  /** A tag such as "lo-fi" or "house": what a composition picks its fragments by. */
  readonly genre: Known<Genre>
  /** What to do when its length is a little off its declared bars at its declared tempo. */
  readonly conform: Conform
}

/**
 * A loop a little longer or shorter than its declared bars is stretched to
 * last them exactly, or kept as cut: restarted on its bars, its tail cut off or
 * its end left silent. New fragments stretch; those saved before the choice
 * existed keep, and sound as they did.
 */
export type Conform = 'stretch' | 'keep'

export const unknownMetadata: FragmentMetadata = {
  bpm: unknown,
  bars: unknown,
  meter: unknown,
  key: unknown,
  instrument: unknown,
  genre: unknown,
  conform: 'stretch',
}

/** Some fields of the metadata: what a description changes, the others staying as they are. */
export type MetadataPatch = Partial<FragmentMetadata>

export type DescribedWithInput = { readonly metadata: FragmentMetadata; readonly patch: MetadataPatch }

export const describedWith = ({ metadata, patch }: DescribedWithInput): FragmentMetadata => ({ ...metadata, ...patch })

export type Fragment = {
  readonly id: FragmentId
  readonly name: string
  readonly origin: FragmentOrigin
  readonly audio: AudioRef
  readonly metadata: FragmentMetadata
  /** When it entered the library, ISO 8601. */
  readonly addedAt: string
  readonly tags: readonly TagName[]
  /** How it plays in every cell that holds it; none is as it is. */
  readonly tweak?: ClipTweak
  /** What the generator said of it, for a section it made; none for any other fragment. */
  readonly generatorDescription?: GeneratorDescription
}

export type StemMetadataInput = { readonly parent: FragmentMetadata; readonly stemName: string }

/** A stem knows what its parent knows, and plays the instrument the separation names. */
export const stemMetadataOf = ({ parent, stemName }: StemMetadataInput): FragmentMetadata => ({
  bpm: inherited(parent.bpm),
  bars: inherited(parent.bars),
  meter: inherited(parent.meter),
  key: inherited(parent.key),
  instrument: declared({ value: stemName, by: 'separation' }),
  genre: inherited(parent.genre),
  conform: parent.conform,
})

type MetadataAndAudio = Pick<Fragment, 'metadata' | 'audio'>

/** How many bars the fragment lasts: as its metadata says; else at its tempo, as the grid plays it; else unknown. */
export const barsOfFragment = ({ metadata, audio }: MetadataAndAudio): number | undefined =>
  valueOf(metadata.bars) ?? barsAtTempo({ metadata, audio })

export type TempoPatchInput = { readonly fragment: MetadataAndAudio; readonly bpm: Known<number> }

/**
 * Another tempo, and the bars its audio lasts at that tempo. Declared bars
 * stay as they are, whoever declared them: they are the anchor, and the
 * timing says how far the new tempo is off them.
 */
export const tempoPatch = ({ fragment, bpm }: TempoPatchInput): MetadataPatch => {
  if (fragment.metadata.bars.type === 'declared') return { bpm }
  const bars = barsAtTempo({ metadata: { ...fragment.metadata, bpm }, audio: fragment.audio })
  return {
    bpm,
    bars: bars === undefined ? unknown : { type: 'estimated', value: bars, by: 'duration', confidence: 'high' },
  }
}

export type MeterPatchInput = { readonly fragment: MetadataAndAudio; readonly meter: Known<Meter> }

/** Another meter: bars estimated from the length are read again in it; declared ones stay. */
export const meterPatch = ({ fragment, meter }: MeterPatchInput): MetadataPatch => {
  const { bars } = fragment.metadata
  if (!(bars.type === 'estimated' && bars.by === 'duration')) return { meter }
  const reread = barsAtTempo({ metadata: { ...fragment.metadata, meter }, audio: fragment.audio })
  return { meter, bars: reread === undefined ? unknown : { ...bars, value: reread } }
}

// Whole bars of its meter, at its tempo; none without a tempo.
const barsAtTempo = ({ metadata, audio }: MetadataAndAudio): number | undefined => {
  const bpm = valueOf(metadata.bpm)
  return bpm === undefined
    ? undefined
    : wholeBarsIn({ seconds: audio.audibleSeconds, tempo: { bpm }, meter: valueOf(metadata.meter) })
}

/** The bars a fragment can be declared to last. */
export const fragmentBarLimits = { min: 1, max: 256 } as const

export type BarsProblem = { readonly type: 'bars_out_of_range'; readonly min: number; readonly max: number }

/** Bars typed by hand: a whole number within the limits, declared by the user; blank clears them. */
export const typedBars = (typed: string): Result<Known<number>, BarsProblem> => {
  if (typed.trim() === '') return ok(unknown)
  const bars = Number(typed)
  const { min, max } = fragmentBarLimits
  return Number.isInteger(bars) && bars >= min && bars <= max
    ? ok(declared({ value: bars, by: 'user' }))
    : failed({ type: 'bars_out_of_range', min, max })
}

// Shorter than this, a fragment is a one-shot: nothing to separate.
const shortestToSeparate = 2

/** Whether splitting it into stems makes sense: not a stem already, not a demo loop made of a few synth voices, not a one-shot. */
export const isSeparable = ({ origin, audio }: Pick<Fragment, 'origin' | 'audio'>): boolean =>
  origin.type !== 'stem_of' && origin.type !== 'demo' && audio.audibleSeconds >= shortestToSeparate
