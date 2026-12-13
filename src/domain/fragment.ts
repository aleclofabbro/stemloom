// The fragments of the library: every piece of audio the user can put in a
// cell, where it came from, and what is known of it.

import { wholeBarsIn } from './bars.ts'
import { bpmValueOf, unknownBpm, type BpmState } from './bpm.ts'
import type { AudioFormat } from './generation.ts'
import { unknownGenre, type GenreState } from './genre.ts'
import { unknownKey, type KeyState } from './key.ts'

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

export type FragmentMetadata = {
  readonly bpm: BpmState
  readonly key: KeyState
  /** Length in bars, when declared. */
  readonly bars: number | undefined
  /** Instrument or stem, when known: "bass", "drums", "vocals". */
  readonly instrument: string | undefined
  /** A tag such as "lo-fi" or "house": what a composition picks its fragments by. */
  readonly genre: GenreState
}

export const unknownMetadata: FragmentMetadata = {
  bpm: unknownBpm,
  key: unknownKey,
  bars: undefined,
  instrument: undefined,
  genre: unknownGenre,
}

export type Fragment = {
  readonly id: FragmentId
  readonly name: string
  readonly origin: FragmentOrigin
  readonly audio: AudioRef
  readonly metadata: FragmentMetadata
  /** When it entered the library, ISO 8601. */
  readonly addedAt: string
}

/** How many bars the fragment lasts: at its tempo when one is known, as the grid plays it; else as declared. */
export const barsOfFragment = ({ metadata, audio }: Pick<Fragment, 'metadata' | 'audio'>): number | undefined => {
  const bpm = bpmValueOf(metadata.bpm)
  return bpm === undefined ? metadata.bars : wholeBarsIn({ seconds: audio.audibleSeconds, tempo: { bpm } })
}

export type WithTempoInput = { readonly fragment: Pick<Fragment, 'metadata' | 'audio'>; readonly bpm: BpmState }

/** The metadata with another tempo, and the bars its audio lasts at that tempo: the two never disagree. */
export const withTempo = ({ fragment, bpm }: WithTempoInput): FragmentMetadata => {
  const metadata = { ...fragment.metadata, bpm }
  return { ...metadata, bars: barsOfFragment({ metadata, audio: fragment.audio }) }
}

// Shorter than this, a fragment is a one-shot: nothing to separate.
const shortestToSeparate = 2

/** Whether splitting it into stems makes sense: not a stem already, not a demo loop made of a few synth voices, not a one-shot. */
export const isSeparable = ({ origin, audio }: Pick<Fragment, 'origin' | 'audio'>): boolean =>
  origin.type !== 'stem_of' && origin.type !== 'demo' && audio.audibleSeconds >= shortestToSeparate
