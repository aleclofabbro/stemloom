import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { readProjectFile, writeProjectFile } from './projectFile.ts'
import { sampleProject } from './sampleProject.ts'

const byId = <T extends { readonly id: string }>(items: readonly T[]) => [...items].sort((a, b) => a.id.localeCompare(b.id))

describe('project file', () => {
  it('reads back what it wrote', () => {
    const read = readProjectFile(writeProjectFile(sampleProject))
    expect(read.type === 'ok' && read.value.facts).toEqual(sampleProject.facts)
    expect(read.type === 'ok' && byId(read.value.audio)).toEqual(byId(sampleProject.audio))
  })

  it('writes version 2', () => {
    const facts = unzipSync(writeProjectFile(sampleProject))['facts.json']
    expect(facts === undefined ? undefined : (JSON.parse(strFromU8(facts)) as unknown)).toMatchObject({
      format: 'stemloom-project',
      version: 2,
    })
  })

  it('lays the zip out as facts.json and audio/<id>.<format>', () => {
    expect(Object.keys(unzipSync(writeProjectFile(sampleProject))).sort()).toEqual([
      'audio/audio-song-bass.mp3',
      'audio/audio-song.mp3',
      'audio/audio-sub.mp3',
      'facts.json',
    ])
  })
})

describe('readProjectFile', () => {
  const header = { format: 'stemloom-project', version: 2, facts: sampleProject.facts }
  const json = (value: unknown) => strToU8(JSON.stringify(value))

  it('names each way a file can be wrong', () => {
    expect(readProjectFile(strToU8('hello'))).toMatchObject({ error: { type: 'not_a_zip' } })
    expect(readProjectFile(zipSync({ 'notes.txt': strToU8('hi') }))).toEqual({
      type: 'failed',
      error: { type: 'missing_facts' },
    })
    expect(readProjectFile(zipSync({ 'facts.json': strToU8('{oops') }))).toMatchObject({
      error: { type: 'unreadable_facts' },
    })
    expect(readProjectFile(zipSync({ 'facts.json': json({ ...header, version: 3 }) }))).toMatchObject({
      error: { type: 'unsupported_format' },
    })
    expect(readProjectFile(zipSync({ 'facts.json': json({ ...header, facts: [{ type: 'oops' }] }) }))).toEqual({
      type: 'failed',
      error: { type: 'invalid_fact', at: 'facts[0].type', expected: expect.stringContaining('fragment_imported') as string },
    })
  })

  it('fails when an audio the facts refer to is missing', () => {
    const file = zipSync({ 'facts.json': json(header), 'audio/audio-sub.mp3': strToU8('sub') })
    expect(readProjectFile(file)).toEqual({ type: 'failed', error: { type: 'missing_audio', audioId: 'audio-song' } })
  })
})
