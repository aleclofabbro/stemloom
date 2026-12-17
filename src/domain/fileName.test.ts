import { describe, expect, it } from 'vitest'
import { fragmentNameOfFile, metadataFromFileName } from './fileName.ts'
import { unknownMetadata } from './fragment.ts'
import { keyName } from './key.ts'
import { valueOf } from './known.ts'

// A readable summary: tempo, bars, key and instrument as written in the name.
const read = (fileName: string) => {
  const { bpm, bars, key, instrument } = metadataFromFileName(fileName)
  const musicalKey = valueOf(key)
  return {
    bpm: valueOf(bpm) ?? bpm.type,
    bars: valueOf(bars),
    key: musicalKey === undefined ? key.type : keyName(musicalKey),
    instrument: valueOf(instrument),
  }
}

describe('metadataFromFileName', () => {
  it('reads a pack loop name', () => {
    expect(read('Drill 90BPM 4Bars Sub Loop Am.wav')).toEqual({ bpm: 90, bars: 4, key: 'Am', instrument: 'sub' })
  })

  it('reads the stem suffix', () => {
    expect(read('Groove_120 bpm_C#min_bass.mp3')).toEqual({ bpm: 120, bars: undefined, key: 'C#m', instrument: 'bass' })
    expect(read('night drive - vocals.mp3')).toMatchObject({ instrument: 'vocals' })
  })

  it('reads spaced and hyphenated forms', () => {
    expect(read('Keys F maj 8 bar 98-bpm.wav')).toEqual({ bpm: 98, bars: 8, key: 'F', instrument: 'keys' })
  })

  it('reads a genre of the vocabulary, as coming from the file name', () => {
    expect(metadataFromFileName('LoFi_Keys_85bpm_Am.wav').genre).toEqual({
      type: 'declared',
      value: 'lo-fi',
      by: 'file_name',
    })
    expect(metadataFromFileName('Drill 90BPM 4Bars Sub Loop Am.wav').genre).toMatchObject({ value: 'drill' })
    expect(metadataFromFileName('Warehouse Chords 124bpm.wav').genre).toEqual({ type: 'unknown' })
  })

  it('declares what it reads as coming from the file name', () => {
    const { bpm, bars, key, instrument } = metadataFromFileName('Drill 90BPM 4Bars Sub Loop Am.wav')
    expect([bpm, bars, key, instrument].map((known) => known.type === 'declared' && known.by)).toEqual(
      Array(4).fill('file_name'),
    )
    expect(bpm).toEqual({ type: 'declared', value: 90, by: 'file_name' })
  })

  it('leaves unknown what is not written', () => {
    expect(metadataFromFileName('field recording 03.wav')).toEqual(unknownMetadata)
    expect(read('Ambient Texture.mp3')).toEqual({ bpm: 'unknown', bars: undefined, key: 'unknown', instrument: undefined })
  })

  it('does not guess from numbers without a unit or out of range', () => {
    expect(read('Loop_90_Am.wav').bpm).toBe('unknown')
    expect(read('Loop 900BPM.wav').bpm).toBe('unknown')
    expect(read('Loop bpm90.wav').bpm).toBe('unknown')
  })

  it('leaves unknown what is written twice with different values', () => {
    expect(read('Loop 90BPM remix 120BPM Am Em.wav')).toMatchObject({ bpm: 'unknown', key: 'unknown' })
    expect(read('Loop 90BPM (90 bpm) Am.wav')).toMatchObject({ bpm: 90, key: 'Am' })
  })
})

describe('fragmentNameOfFile', () => {
  it('drops the extension and keeps the rest as written', () => {
    expect(fragmentNameOfFile('Drill 90BPM 4Bars Sub Loop Am.wav')).toBe('Drill 90BPM 4Bars Sub Loop Am')
    expect(fragmentNameOfFile('groove_bass.mp3')).toBe('groove_bass')
  })
})
