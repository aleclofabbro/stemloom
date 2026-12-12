import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readStemsZip } from './stemsZip.ts'

describe('readStemsZip', () => {
  it('gives one stem per audio file, named after the file', () => {
    const zip = zipSync({
      'stems/vocals.mp3': strToU8('vocal bytes'),
      'stems/instrumental.MP3': strToU8('instrumental bytes'),
      'stems/': new Uint8Array(),
    })
    const result = readStemsZip(zip)
    expect(result.type).toBe('ok')
    if (result.type !== 'ok') return
    expect(result.value.map(({ name, audio }) => [name, audio.format, audio.bytes.length])).toEqual([
      ['vocals', 'mp3', 11],
      ['instrumental', 'mp3', 18],
    ])
  })

  it('skips files that are not audio and macOS metadata', () => {
    const zip = zipSync({
      'drums.wav': strToU8('drum bytes'),
      'readme.txt': strToU8('hello'),
      '__MACOSX/._drums.wav': strToU8('meta'),
    })
    const result = readStemsZip(zip)
    expect(result.type === 'ok' ? result.value.map(({ name }) => name) : result).toEqual(['drums'])
  })

  it('fails on bytes that are not a zip', () => {
    expect(readStemsZip(strToU8('{"oops":true}')).type).toBe('failed')
  })

  it('fails on a zip without audio', () => {
    expect(readStemsZip(zipSync({ 'notes.txt': strToU8('no audio') }))).toEqual({
      type: 'failed',
      error: { type: 'unreadable_zip', message: 'The zip holds no audio file.' },
    })
  })
})
