import { describe, expect, it } from 'vitest'
import { encodeWav } from '../adapters/audio/wav.ts'
import { foldFacts } from '../domain/facts.ts'
import { audioFormatOfFile, importAudioFiles, type FileToImport } from './importFiles.ts'
import { testPorts } from './testPorts.ts'

const fileOf = ({ name, type = '', bytes }: { name: string; type?: string; bytes: Uint8Array }): FileToImport => ({
  name,
  type,
  arrayBuffer: () => Promise.resolve(Uint8Array.from(bytes).buffer),
})

const wav = (seconds: number) =>
  encodeWav({ channels: [Float32Array.from({ length: seconds * 100 }, () => 0.5)], sampleRate: 100 })

describe('importAudioFiles', () => {
  it('imports audio with the metadata of its name, and skips what it cannot use, saying why', async () => {
    const ports = await testPorts()
    const outcome = await importAudioFiles({
      ports,
      files: [
        fileOf({ name: 'Drill 90BPM 4Bars Sub Loop Am.wav', bytes: wav(2) }),
        fileOf({ name: 'notes.txt', type: 'text/plain', bytes: new Uint8Array([1]) }),
        fileOf({ name: 'broken.mp3', bytes: new Uint8Array([1, 2, 3]) }),
      ],
    })
    expect(outcome.skipped).toEqual([
      { fileName: 'notes.txt', reason: { type: 'not_mp3_or_wav' } },
      { fileName: 'broken.mp3', reason: { type: 'undecodable', message: 'Not a WAV.' } },
    ])
    const [sub] = foldFacts(await ports.store.readFacts()).library
    expect(sub?.name).toBe('Drill 90BPM 4Bars Sub Loop Am')
    expect(sub?.origin).toEqual({ type: 'imported', fileName: 'Drill 90BPM 4Bars Sub Loop Am.wav' })
    expect(sub?.metadata.bpm).toEqual({ type: 'declared', bpm: 90, source: 'file_name' })
    expect(sub?.audio.audibleSeconds).toBe(2)
    expect(sub === undefined ? undefined : await ports.store.readAudio(sub.audio.id)).toEqual({
      format: 'wav',
      bytes: wav(2),
    })
  })
})

describe('audioFormatOfFile', () => {
  it.each([
    [{ name: 'a.mp3', type: '' }, 'mp3'],
    [{ name: 'a', type: 'audio/mpeg' }, 'mp3'],
    [{ name: 'a.WAV', type: '' }, 'wav'],
    [{ name: 'a.wav', type: 'audio/x-wav' }, 'wav'],
    [{ name: 'a.flac', type: 'audio/flac' }, undefined],
  ])('%j → %s', (file, format) => {
    expect(audioFormatOfFile(file)).toBe(format)
  })
})
