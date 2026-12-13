// A small project for the storage tests: two fragments, one stem, two grid edits.

import type { Fact, FragmentEntry } from '../../domain/facts.ts'
import { unknownMetadata } from '../../domain/fragment.ts'
import { declaredKey } from '../../domain/key.ts'
import type { ProjectContents } from './projectContents.ts'

const at = '2026-12-13T10:00:00.000Z'

const entry = (id: string): FragmentEntry => ({
  id,
  name: id,
  audio: { id: `audio-${id}`, format: 'mp3', audibleSeconds: 10.67 },
  metadata: {
    bpm: { type: 'declared', bpm: 90, source: 'file_name' },
    key: declaredKey({ tonic: 9, mode: 'minor' }),
    bars: 4,
    instrument: undefined,
    genre: { type: 'declared', genre: 'drill', source: 'file_name' },
  },
})

export const sampleFacts: readonly Fact[] = [
  { type: 'fragment_imported', at, fragment: entry('sub'), fileName: 'Drill 90BPM 4Bars Sub Loop Am.mp3' },
  { type: 'section_generated', at, fragment: { ...entry('song'), metadata: unknownMetadata }, prompt: 'Lo-fi, 90 BPM' },
  { type: 'stems_separated', at, parentId: 'song', stems: [{ ...entry('song-bass'), stemName: 'bass' }] },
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
