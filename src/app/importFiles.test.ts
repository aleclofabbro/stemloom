import { describe, expect, it } from 'vitest'
import { acidChunk, withChunks } from '../adapters/audio/fileTagsBytes.ts'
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
      library: [],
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
    expect(sub?.metadata.bpm).toEqual({ type: 'declared', value: 90, by: 'file_name' })
    expect(sub?.audio.audibleSeconds).toBe(2)
    expect(sub === undefined ? undefined : await ports.store.readAudio(sub.audio.id)).toEqual({
      format: 'wav',
      bytes: wav(2),
    })
  })
})

describe('importAudioFiles, the tags inside a file', () => {
  it('declares the tempo, bars and meter of its ACID chunk, before those of its name', async () => {
    const ports = await testPorts()
    const tagged = withChunks({ wav: wav(2), chunks: [acidChunk({ bpm: 96, beats: 8, numerator: 4, denominator: 4 })] })
    const outcome = await importAudioFiles({ ports, library: [], files: [fileOf({ name: 'Groove 90 bpm.wav', bytes: tagged })] })
    const [fact] = outcome.facts
    // The fact of the import carries what was read.
    expect(fact?.type === 'fragment_imported' ? fact.fragment.metadata : undefined).toMatchObject({
      bpm: { type: 'declared', value: 96, by: 'file_tags' },
      bars: { type: 'declared', value: 2, by: 'file_tags' },
      meter: { type: 'declared', value: { beats: 4, unit: 4 }, by: 'file_tags' },
    })
  })
})

describe('importAudioFiles, the same file twice', () => {
  it('leaves out a file already in the library, or twice in the same drop, and says under which name', async () => {
    const ports = await testPorts()
    const drill = () => fileOf({ name: 'Drill 90BPM 4Bars Sub Loop Am.wav', bytes: wav(2) })
    const first = await importAudioFiles({ ports, library: [], files: [drill(), drill()] })
    expect(first.facts).toHaveLength(1)
    expect(first.skipped).toEqual([
      { fileName: 'Drill 90BPM 4Bars Sub Loop Am.wav', reason: { type: 'already_in_library', name: 'Drill 90BPM 4Bars Sub Loop Am' } },
    ])
    const { library } = foldFacts(await ports.store.readFacts())
    const again = await importAudioFiles({ ports, library, files: [drill(), fileOf({ name: 'Drill 90BPM 4Bars Sub Loop Am.wav', bytes: wav(3) })] })
    // The same name with another length is another file.
    expect(again.facts).toHaveLength(1)
    expect(again.skipped.map(({ reason }) => reason.type)).toEqual(['already_in_library'])
  })
})

describe('importAudioFiles, a folder dropped', () => {
  it('tags the files of a folder with it as a pack, and those dropped alone with nothing', async () => {
    const ports = await testPorts()
    await importAudioFiles({
      ports,
      library: [],
      files: [{ ...fileOf({ name: 'a.wav', bytes: wav(2) }), folder: 'LoFi Vol1' }, fileOf({ name: 'b.wav', bytes: wav(3) })],
    })
    const library = foldFacts(await ports.store.readFacts()).library
    expect(library.map(({ name, tags }) => [name, tags])).toEqual([
      ['a', ['pack/lofi vol1']],
      ['b', []],
    ])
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
