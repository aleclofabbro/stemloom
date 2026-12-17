// The fact log as JSON: what IndexedDB holds and what a project file carries.
// Facts are plain data, so writing is JSON itself; reading checks every field,
// because a project file can come from anywhere.

import type { Fact } from '../../domain/facts.ts'
import type { Conform, FragmentMetadata } from '../../domain/fragment.ts'
import { own, type Inherited } from '../../domain/grid.ts'
import type { Known } from '../../domain/known.ts'
import { array, boolean, literal, mapped, number, object, oneOf, optional, partial, string, tagged, withDefault, type Decoded, type Decoder } from './decode.ts'
import { metadataV1 } from './metadataV1.ts'

const pitchClass = literal(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)

const musicalKey = object({ tonic: pitchClass, mode: literal('major', 'minor') })

const keyState = tagged({ declared: object({ key: musicalKey }), unknown: object({}) })

const declaredBy = literal('user', 'brief', 'file_name', 'file_tags', 'demo', 'parent', 'separation', 'grid', 'unrecorded')

const estimatedBy = literal('duration', 'api')

const known = <T>(value: Decoder<T>): Decoder<Known<T>> =>
  tagged({
    declared: object({ value, by: declaredBy }),
    estimated: object({ value, by: estimatedBy, confidence: literal('low', 'medium', 'high') }),
    unknown: object({}),
  })

const meter = object({ beats: number, unit: literal(2, 4, 8, 16) })

const conform = literal('stretch', 'keep')

const metadataFields = {
  bpm: known(number),
  bars: known(number),
  meter: known(meter),
  key: known(musicalKey),
  instrument: known(string),
  genre: known(string),
  conform,
}

// Metadata written before the choice to stretch existed keeps its loops as they were cut: they sound as they did.
const currentMetadata = object({ ...metadataFields, conform: withDefault<Conform>({ decode: conform, fallback: 'keep' }) })

// Facts written by the first version carry metadata in its own shape: read into today's.
const metadata: Decoder<FragmentMetadata> = oneOf(currentMetadata, metadataV1)

// A tempo range open at the top is written with an infinite top, which JSON writes as null.
const bpmRange = object({ min: number, max: withDefault({ decode: number, fallback: Number.POSITIVE_INFINITY }) })

const libraryFilter = partial({
  text: string,
  genre: string,
  bpmRange,
  key: musicalKey,
  instrument: string,
  tags: object({ all: array(string), any: array(string), none: array(string) }),
  meter,
  kind: literal('loop', 'one_shot', 'long'),
})

const fragmentFields = {
  id: string,
  name: string,
  audio: object({ id: string, format: literal('mp3', 'wav'), audibleSeconds: number }),
  metadata,
}

const fragmentEntry = object(fragmentFields)

const tempo = object({ bpm: number })

// Written before tempo and key were inherited, a section's were its own: it plays as it did.
const inheritedOr = <T>(value: Decoder<T>): Decoder<Inherited<T>> =>
  oneOf<Inherited<T>>(tagged({ inherited: object({}), own: object({ value }) }), mapped({ decode: value, to: own }))

const gridParamsFields = { tempo: inheritedOr(tempo), key: inheritedOr(keyState) }

const sectionFields = { name: string, bars: number, ...gridParamsFields }

const sectionParams = object(sectionFields)

const cellPlace = object({ sectionId: string, trackId: string })

const path = array(cellPlace)

// Only what changes.
const loopTweak = partial({
  semitones: number,
  pitch: literal('follow', 'keep'),
  time: literal('normal', 'half', 'double'),
  gainDb: number,
})

const clipTweak = partial({ gainDb: number, formants: boolean })

const gridEdit = tagged({
  add_track: object({
    path,
    track: object({ id: string, name: string, thread: optional(number), volume: optional(number) }),
  }),
  rename_track: object({ path, trackId: string, name: string }),
  remove_track: object({ path, trackId: string }),
  add_section: object({ path, sectionId: string, params: sectionParams }),
  remove_section: object({ path, sectionId: string }),
  set_cell: object({
    path,
    sectionId: string,
    trackId: string,
    content: tagged({ empty: object({}), loop: object({ fragmentId: string }), section: object({}) }),
  }),
  // Older facts carry every field; newer ones only what changed.
  set_section_params: object({ path, sectionId: string, params: partial(sectionFields) }),
  set_cell_tweak: object({ path, sectionId: string, trackId: string, tweak: loopTweak }),
  set_grid_params: object({ path, params: partial(gridParamsFields) }),
  set_track_volume: object({ path, trackId: string, volume: number }),
  set_section_repeat: object({ path, sectionId: string, repeat: number }),
  duplicate_section: object({ path, sectionId: string, copyId: string, name: string }),
  move_section: object({ path, sectionId: string, index: number }),
  move_cell: object({ path, from: cellPlace, to: cellPlace }),
  copy_cell: object({ path, from: cellPlace, to: cellPlace }),
})

const factShapes = tagged({
  // Facts written before tags have none (here and for the demo loops).
  fragment_imported: object({ at: string, fragment: fragmentEntry, fileName: string, tags: withDefault({ decode: array(string), fallback: [] }) }),
  loop_generated: object({ at: string, fragment: fragmentEntry, brief: string }),
  section_generated: object({ at: string, fragment: fragmentEntry, prompt: string }),
  demo_loop_added: object({ at: string, fragment: fragmentEntry, tags: withDefault({ decode: array(string), fallback: [] }) }),
  song_rendered: object({
    at: string,
    fragment: fragmentEntry,
    source: object({ from: string, renderer: literal('elevenmusic', 'preview'), seed: number, transitions: number }),
  }),
  stems_separated: object({
    at: string,
    parentId: string,
    stems: array(object({ ...fragmentFields, stemName: string })),
  }),
  fragment_described: object({ at: string, fragmentId: string, patch: partial(metadataFields) }),
  // Written before descriptions carried only what changed: the whole metadata, read as a patch of every field.
  fragment_metadata_corrected: object({ at: string, fragmentId: string, metadata }),
  fragment_api_described: object({
    at: string,
    fragmentId: string,
    from: literal('detailed'),
    title: string,
    description: string,
    genres: array(string),
    styles: array(string),
  }),
  fragment_tags_changed: object({ at: string, fragmentIds: array(string), add: array(string), remove: array(string) }),
  tag_styled: object({ at: string, tag: string, color: literal(1, 2, 3, 4, 5, 6, 7, 8) }),
  filter_saved: object({ at: string, name: string, filter: libraryFilter }),
  filter_removed: object({ at: string, name: string }),
  clip_tweaked: object({ at: string, fragmentId: string, tweak: clipTweak }),
  fragment_renamed: object({ at: string, fragmentId: string, name: string }),
  fragment_removed: object({ at: string, fragmentId: string }),
  grid_edited: object({ at: string, edit: gridEdit }),
  song_composed: object({ at: string, path, seed: number }),
  step_undone: object({ at: string }),
  step_redone: object({ at: string }),
})

type FactShape = Decoded<typeof factShapes>

// A correction of the first version is a description of every field.
const upcastFact = (fact: FactShape): Fact =>
  fact.type === 'fragment_metadata_corrected'
    ? { type: 'fragment_described', at: fact.at, fragmentId: fact.fragmentId, patch: fact.metadata }
    : fact

export const decodeFact: Decoder<Fact> = mapped({ decode: factShapes, to: upcastFact })

export const decodeFacts: Decoder<readonly Fact[]> = array(decodeFact)
