import { describe, expect, it } from 'vitest'
import { metadataOfImportedFile } from './fileTags.ts'

describe('metadataOfImportedFile', () => {
  it('takes the tags of the file over its name, and the name for what the tags leave out', () => {
    const metadata = metadataOfImportedFile({
      fileName: 'Drill 90BPM 4Bars Sub Loop Am.wav',
      tags: { bpm: 92, meter: { beats: 4, unit: 4 }, genre: 'Hip-Hop' },
    })
    expect(metadata).toEqual({
      bpm: { type: 'declared', value: 92, by: 'file_tags' },
      bars: { type: 'declared', value: 4, by: 'file_name' },
      meter: { type: 'declared', value: { beats: 4, unit: 4 }, by: 'file_tags' },
      key: { type: 'declared', value: { tonic: 9, mode: 'minor' }, by: 'file_name' },
      instrument: { type: 'declared', value: 'sub', by: 'file_name' },
      genre: { type: 'declared', value: 'hip hop', by: 'file_tags' },
      conform: 'stretch',
    })
  })

  it('leaves out a tempo or bars no loop has', () => {
    const metadata = metadataOfImportedFile({ fileName: 'loop.wav', tags: { bpm: 0, bars: 0.5 } })
    expect([metadata.bpm, metadata.bars]).toEqual([{ type: 'unknown' }, { type: 'unknown' }])
  })

  it('is the name alone without tags', () => {
    expect(metadataOfImportedFile({ fileName: 'Keys 98 bpm.wav', tags: {} }).bpm).toEqual({ type: 'declared', value: 98, by: 'file_name' })
  })
})
