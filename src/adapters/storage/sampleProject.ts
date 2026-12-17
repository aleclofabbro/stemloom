// A small project for the storage tests: two fragments, one stem, two grid edits.

import type { Fact, FragmentEntry } from '../../domain/facts.ts'
import { unknownMetadata } from '../../domain/fragment.ts'
import { declared, unknown } from '../../domain/known.ts'
import type { ProjectContents } from './projectContents.ts'

const at = '2026-12-13T10:00:00.000Z'

const entry = (id: string): FragmentEntry => ({
  id,
  name: id,
  audio: { id: `audio-${id}`, format: 'mp3', audibleSeconds: 10.67 },
  metadata: {
    bpm: declared({ value: 90, by: 'file_name' }),
    bars: declared({ value: 4, by: 'file_name' }),
    meter: unknown,
    key: declared({ value: { tonic: 9, mode: 'minor' }, by: 'file_name' }),
    instrument: unknown,
    genre: declared({ value: 'drill', by: 'file_name' }),
    conform: 'stretch',
  },
})

export const sampleFacts: readonly Fact[] = [
  { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'Drill 90BPM 4Bars Sub Loop Am.mp3', tags: [] },
  { type: 'section_generated', at, fragment: { ...entry('song'), metadata: unknownMetadata }, prompt: 'Lo-fi, 90 BPM' },
  { type: 'stems_separated', at, parentId: 'song', stems: [{ ...entry('song-bass'), stemName: 'bass' }] },
  {
    type: 'fragment_described',
    at,
    fragmentId: 'sub',
    patch: { instrument: declared({ value: 'bass', by: 'user' }), meter: declared({ value: { beats: 4, unit: 4 }, by: 'user' }) },
  },
  {
    type: 'grid_edited',
    at,
    edit: {
      type: 'set_cell',
      path: [{ sectionId: 'a', trackId: 't' }],
      sectionId: 'b',
      trackId: 'u',
      content: { type: 'section' },
    },
  },
  { type: 'grid_edited', at, edit: { type: 'rename_track', path: [], trackId: 't', name: 'Low end' } },
  { type: 'grid_edited', at, edit: { type: 'set_track_volume', path: [], trackId: 't', volume: -6 } },
  { type: 'grid_edited', at, edit: { type: 'set_section_repeat', path: [], sectionId: 'a', repeat: 2 } },
  { type: 'grid_edited', at, edit: { type: 'duplicate_section', path: [], sectionId: 'a', copyId: 'a2', name: 'A copy' } },
  { type: 'grid_edited', at, edit: { type: 'move_section', path: [], sectionId: 'a2', index: 0 } },
  {
    type: 'grid_edited',
    at,
    edit: { type: 'copy_cell', path: [], from: { sectionId: 'a', trackId: 't' }, to: { sectionId: 'a2', trackId: 't' } },
  },
  {
    type: 'grid_edited',
    at,
    edit: { type: 'move_cell', path: [], from: { sectionId: 'a2', trackId: 't' }, to: { sectionId: 'a', trackId: 't' } },
  },
  { type: 'step_undone', at },
  { type: 'step_redone', at },
]

const bytes = (text: string): Uint8Array => new TextEncoder().encode(text)

export const sampleProject: ProjectContents = {
  facts: sampleFacts,
  audio: [
    { id: 'audio-sub', audio: { format: 'mp3', bytes: bytes('sub') } },
    { id: 'audio-song', audio: { format: 'mp3', bytes: bytes('song') } },
    { id: 'audio-song-bass', audio: { format: 'mp3', bytes: bytes('song bass') } },
  ],
}
