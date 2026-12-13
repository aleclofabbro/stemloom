import { describe, expect, it } from 'vitest'
import { encodeWav, wavDurationSeconds } from './wav.ts'

describe('encodeWav', () => {
  it('writes a 16-bit mono WAV whose length reads back', () => {
    const bytes = encodeWav({ channels: [new Float32Array(44_100)], sampleRate: 44_100 })
    expect(bytes.length).toBe(44 + 2 * 44_100)
    expect(new TextDecoder().decode(bytes.subarray(0, 4))).toBe('RIFF')
    expect(wavDurationSeconds(bytes)).toBe(1)
  })

  it('interleaves the channels of a stereo WAV', () => {
    const bytes = encodeWav({ channels: [Float32Array.of(1, 0), Float32Array.of(-1, 0.5)], sampleRate: 8_000 })
    const view = new DataView(bytes.buffer)
    expect(view.getUint16(22, true)).toBe(2)
    expect([44, 46, 48, 50].map((offset) => view.getInt16(offset, true))).toEqual([32767, -32767, 0, 16384])
    expect(wavDurationSeconds(bytes)).toBe(2 / 8_000)
  })

  it('clips samples outside -1..1', () => {
    const bytes = encodeWav({ channels: [Float32Array.of(2, -2)], sampleRate: 8_000 })
    const view = new DataView(bytes.buffer)
    expect([view.getInt16(44, true), view.getInt16(46, true)]).toEqual([32767, -32767])
  })

  it('reads no length from bytes that are not a WAV', () => {
    expect(wavDurationSeconds(new Uint8Array(100))).toBeUndefined()
  })
})
