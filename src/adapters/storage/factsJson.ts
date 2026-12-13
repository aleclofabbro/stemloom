// The fact log as JSON: what IndexedDB holds and what a project file carries.
// Facts are plain data, so writing is JSON itself; reading checks every field,
// because a project file can come from anywhere.

import type { Fact } from '../../domain/facts.ts'
import { unknownGenre } from '../../domain/genre.ts'
import { array, literal, number, object, optional, partial, string, tagged, withDefault, type Decoder } from './decode.ts'

const pitchClass = literal(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11)

const keyState = tagged({
  declared: object({ key: object({ tonic: pitchClass, mode: literal('major', 'minor') }) }),
  unknown: object({}),
})

const bpmState = tagged({
  declared: object({ bpm: number, source: literal('brief', 'file_name', 'manual', 'demo') }),
  estimated_from_duration: object({ bpm: number, bars: literal(1, 2, 4, 8, 16) }),
  unknown: object({}),
})

const genreState = tagged({
  declared: object({ genre: string, source: literal('brief', 'file_name', 'manual', 'demo') }),
  unknown: object({}),
})

const metadata = object({
  bpm: bpmState,
  key: keyState,
  bars: optional(number),
  instrument: optional(string),
  // Facts written before genres existed have none: unknown.
  genre: withDefault({ decode: genreState, fallback: unknownGenre }),
})

const fragmentFields = {
  id: string,
  name: string,
  audio: object({ id: string, format: literal('mp3', 'wav'), audibleSeconds: number }),
  metadata,
}

const fragmentEntry = object(fragmentFields)

const tempo = object({ bpm: number })

const sectionFields = { name: string, bars: number, tempo, key: keyState }

const sectionParams = object(sectionFields)

const cellPlace = object({ sectionId: string, trackId: string })

const path = array(cellPlace)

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
  set_track_volume: object({ path, trackId: string, volume: number }),
  set_section_repeat: object({ path, sectionId: string, repeat: number }),
  duplicate_section: object({ path, sectionId: string, copyId: string, name: string }),
  move_section: object({ path, sectionId: string, index: number }),
  move_cell: object({ path, from: cellPlace, to: cellPlace }),
  copy_cell: object({ path, from: cellPlace, to: cellPlace }),
})

export const decodeFact: Decoder<Fact> = tagged({
  fragment_imported: object({ at: string, fragment: fragmentEntry, fileName: string }),
  loop_generated: object({ at: string, fragment: fragmentEntry, brief: string }),
  section_generated: object({ at: string, fragment: fragmentEntry, prompt: string }),
  demo_loop_added: object({ at: string, fragment: fragmentEntry }),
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
  fragment_metadata_corrected: object({ at: string, fragmentId: string, metadata }),
  fragment_renamed: object({ at: string, fragmentId: string, name: string }),
  fragment_removed: object({ at: string, fragmentId: string }),
  grid_edited: object({ at: string, edit: gridEdit }),
  song_composed: object({ at: string, path, seed: number }),
  step_undone: object({ at: string }),
  step_redone: object({ at: string }),
})

export const decodeFacts: Decoder<readonly Fact[]> = array(decodeFact)
