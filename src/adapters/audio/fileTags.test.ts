import { describe, expect, it } from 'vitest'
import { readFileTags } from './fileTags.ts'
import { encodeWav } from './wav.ts'
import { acidChunk, id3Tag, withChunks } from './fileTagsBytes.ts'

const wav = () => encodeWav({ channels: [new Float32Array(100)], sampleRate: 100 })

describe('readFileTags, the ACID chunk of a WAV', () => {
  it('reads tempo, meter and bars from a loop', () => {
    const bytes = withChunks({ wav: wav(), chunks: [acidChunk({ bpm: 92, beats: 16, numerator: 4, denominator: 4 })] })
    expect(readFileTags({ format: 'wav', bytes })).toEqual({ bpm: 92, bars: 4, meter: { beats: 4, unit: 4 } })
  })

  it('reads bars in the meter of the loop: 12 eighths of 6/8 are two bars', () => {
    const bytes = withChunks({ wav: wav(), chunks: [acidChunk({ bpm: 70, beats: 12, numerator: 6, denominator: 8 })] })
    expect(readFileTags({ format: 'wav', bytes })).toEqual({ bpm: 70, bars: 2, meter: { beats: 6, unit: 8 } })
  })

  it('reads no bars from beats that do not make whole bars, and no meter from an odd one', () => {
    const bytes = withChunks({ wav: wav(), chunks: [acidChunk({ bpm: 120, beats: 6, numerator: 4, denominator: 3 })] })
    expect(readFileTags({ format: 'wav', bytes })).toEqual({ bpm: 120 })
    const halfBar = withChunks({ wav: wav(), chunks: [acidChunk({ bpm: 120, beats: 6, numerator: 4, denominator: 4 })] })
    expect(readFileTags({ format: 'wav', bytes: halfBar })).toEqual({ bpm: 120, meter: { beats: 4, unit: 4 } })
  })

  it('reads nothing from a one-shot, and nothing of the root note: it says no mode', () => {
    const oneShot = acidChunk({ bpm: 120, beats: 4, numerator: 4, denominator: 4, flags: 0x01 | 0x02, rootNote: 57 })
    expect(readFileTags({ format: 'wav', bytes: withChunks({ wav: wav(), chunks: [oneShot] }) })).toEqual({})
    const rooted = acidChunk({ bpm: 120, beats: 4, numerator: 4, denominator: 4, flags: 0x02, rootNote: 57 })
    expect(readFileTags({ format: 'wav', bytes: withChunks({ wav: wav(), chunks: [rooted] }) })).not.toHaveProperty('key')
  })

  it('reads an ID3 chunk of a WAV too, its tempo second to the ACID one', () => {
    const bytes = withChunks({
      wav: wav(),
      chunks: [
        { id: 'id3 ', body: id3Tag({ version: 3, frames: { TBPM: '100', TKEY: 'Am' } }) },
        acidChunk({ bpm: 90, beats: 8, numerator: 4, denominator: 4 }),
      ],
    })
    expect(readFileTags({ format: 'wav', bytes })).toEqual({ bpm: 90, bars: 2, meter: { beats: 4, unit: 4 }, key: { tonic: 9, mode: 'minor' } })
  })

  it('reads nothing from a plain WAV, or from bytes that are not one', () => {
    expect(readFileTags({ format: 'wav', bytes: wav() })).toEqual({})
    expect(readFileTags({ format: 'wav', bytes: new Uint8Array([1, 2, 3]) })).toEqual({})
  })
})

describe('readFileTags, the ID3v2 tag of an MP3', () => {
  const mp3 = (tag: Uint8Array) => Uint8Array.from([...tag, 0xff, 0xfb, 0x90, 0x00])

  it.each([2, 3, 4] as const)('reads tempo, key and genre of ID3v2.%i', (version) => {
    const bytes = mp3(id3Tag({ version, frames: { TBPM: '128', TKEY: 'F#m', TCON: 'Deep House', TIT2: 'Night' } }))
    expect(readFileTags({ format: 'mp3', bytes })).toEqual({ bpm: 128, key: { tonic: 6, mode: 'minor' }, genre: 'Deep House' })
  })

  it('reads a key without "m" as major, a long one as written, and "o" as none', () => {
    const keyOf = (TKEY: string) => readFileTags({ format: 'mp3', bytes: mp3(id3Tag({ version: 3, frames: { TKEY } })) }).key
    expect(keyOf('Eb')).toEqual({ tonic: 3, mode: 'major' })
    expect(keyOf('C minor')).toEqual({ tonic: 0, mode: 'minor' })
    expect(keyOf('o')).toBeUndefined()
  })

  it('reads UTF-16 text with its byte order mark', () => {
    const bytes = mp3(id3Tag({ version: 3, frames: { TCON: 'Lo-Fi' }, encoding: 'utf-16' }))
    expect(readFileTags({ format: 'mp3', bytes })).toEqual({ genre: 'Lo-Fi' })
  })

  it('keeps the words of a genre that refers to the ID3v1 list, and nothing of a bare number', () => {
    const genreOf = (TCON: string) => readFileTags({ format: 'mp3', bytes: mp3(id3Tag({ version: 3, frames: { TCON } })) }).genre
    expect(genreOf('(7)Hip-Hop')).toBe('Hip-Hop')
    expect(genreOf('(17)')).toBeUndefined()
    expect(genreOf('17')).toBeUndefined()
  })

  it('reads nothing from an MP3 without a tag, or with an unsynchronised one', () => {
    expect(readFileTags({ format: 'mp3', bytes: mp3(new Uint8Array()) })).toEqual({})
    const unsynchronised = id3Tag({ version: 3, frames: { TBPM: '90' } })
    unsynchronised[5] = 0x80
    expect(readFileTags({ format: 'mp3', bytes: mp3(unsynchronised) })).toEqual({})
  })
})
