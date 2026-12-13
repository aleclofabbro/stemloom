// The fragments of the library: every piece of audio the user can put in a
// cell, where it came from, and what is known of it.

import { unknownBpm, type BpmState } from './bpm.ts'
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
