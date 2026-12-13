import { describe, expect, it } from 'vitest'
import { decodeWav, encodeWav, wavDurationSeconds } from './wav.ts'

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

describe('decodeWav', () => {
  it('reads back what encodeWav wrote, channel by channel', () => {
    const left = Float32Array.from([0, 0.5, -0.5, 1])
    const right = Float32Array.from([1, -1, 0.25, 0])
    const decoded = decodeWav(encodeWav({ channels: [left, right], sampleRate: 8_000 }))
    expect(decoded?.sampleRate).toBe(8_000)
    expect(decoded?.channels).toHaveLength(2)
    decoded?.channels.forEach((samples, channel) => {
      Array.from(samples).forEach((sample, index) => {
        expect(sample).toBeCloseTo([left, right][channel]?.[index] ?? NaN, 4)
      })
    })
  })

  it('gives nothing for bytes that are not a WAV', () => {
    expect(decodeWav(Uint8Array.from([1, 2, 3]))).toBeUndefined()
  })
})
