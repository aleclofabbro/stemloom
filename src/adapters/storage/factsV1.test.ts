// A project saved before the metadata knew where each value came from: the
// facts written by that build, frozen in __fixtures__/facts-v1.json (a demo
// song with nested grids, two imported loops, a generated section and its
// stem, hand corrections, a rendered song, an undo and a redo), and how its
// song sounded then, in __fixtures__/facts-v1.sound.json. Whatever the facts
// become, these must still open, and sound the same.

import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { foldFacts, type Project } from '../../domain/facts.ts'
import { unknownMetadata, type Fragment } from '../../domain/fragment.ts'
import { planGrid, soundOf } from '../../domain/renderPlan.ts'
import savedFile from './__fixtures__/facts-v1.json'
import savedSound from './__fixtures__/facts-v1.sound.json'
import { decodeFacts } from './factsJson.ts'
import { readProjectFile } from './projectFile.ts'

const decoded = decodeFacts(savedFile.facts)

const project = (): Project => {
  if (decoded.type === 'failed') throw new Error(`facts-v1.json does not decode: ${JSON.stringify(decoded.error)}`)
  return foldFacts(decoded.value)
}

const fragmentNamed = (name: string): Fragment => {
  const fragment = project().library.find((each) => each.name === name)
  if (fragment === undefined) throw new Error(`${name} is not in the library`)
  return fragment
}

describe('a project saved as version 1', () => {
  it('decodes, and every fact applies', () => {
    expect(decoded.type).toBe('ok')
    expect(project().rejected).toEqual([])
    expect(project().library).toHaveLength(17)
  })

  it('sounds as it did', () => {
    const { song, library } = project()
    expect(JSON.parse(soundOf(planGrid({ grid: song, library })))).toEqual(savedSound)
  })

  // Its sections keep the tempo and key they had as their own; the song takes those of its first.
  it('gives the song the tempo and key of its first section, and every section its own', () => {
    const { song } = project()
    const am = { type: 'declared', key: { tonic: 9, mode: 'minor' } }
    expect(song.params).toEqual({ tempo: { type: 'own', value: { bpm: 84 } }, key: { type: 'own', value: am } })
    expect(song.sections.every(({ tempo, key }) => tempo.type === 'own' && key.type === 'own')).toBe(true)
  })

  it('opens as a project file, with its audio', () => {
    const audio = Object.fromEntries(project().library.map(({ audio: { id, format } }) => [`audio/${id}.${format}`, strToU8(id)]))
    const file = zipSync({ 'facts.json': strToU8(JSON.stringify(savedFile)), ...audio })
    const read = readProjectFile(file)
    expect(read.type === 'ok' && foldFacts(read.value.facts).library).toEqual(project().library)
  })

  // Then, only tempo and genre said who declared them; bars went with the tempo.
  // Its loops were never stretched to their bars: they keep being played as cut.
  it('keeps what was known of a demo loop', () => {
    expect(fragmentNamed('Round bass').metadata).toEqual({
      bpm: { type: 'declared', value: 84, by: 'demo' },
      bars: { type: 'declared', value: 4, by: 'demo' },
      meter: { type: 'unknown' },
      key: { type: 'declared', value: { tonic: 9, mode: 'minor' }, by: 'unrecorded' },
      instrument: { type: 'declared', value: 'bass', by: 'unrecorded' },
      genre: { type: 'declared', value: 'lo-fi', by: 'demo' },
      conform: 'keep',
    })
  })

  it('keeps an import as corrected by hand', () => {
    expect(fragmentNamed('Drill 90BPM 4Bars Sub Loop Am').metadata).toEqual({
      bpm: { type: 'declared', value: 90, by: 'user' },
      bars: { type: 'declared', value: 4, by: 'user' },
      meter: { type: 'unknown' },
      key: { type: 'declared', value: { tonic: 4, mode: 'minor' }, by: 'unrecorded' },
      instrument: { type: 'declared', value: 'bass', by: 'unrecorded' },
      genre: { type: 'declared', value: 'drill', by: 'file_name' },
      conform: 'keep',
    })
  })

  it('keeps an import whose name gives no tempo', () => {
    expect(fragmentNamed('Warm Chords Loop Cmaj').metadata).toEqual({
      bpm: { type: 'unknown' },
      bars: { type: 'unknown' },
      meter: { type: 'unknown' },
      key: { type: 'declared', value: { tonic: 0, mode: 'major' }, by: 'unrecorded' },
      instrument: { type: 'declared', value: 'chords', by: 'unrecorded' },
      genre: { type: 'unknown' },
      conform: 'keep',
    })
  })

  it('keeps a generated section and its stem', () => {
    const brief = {
      bpm: { type: 'declared', value: 90, by: 'brief' },
      bars: { type: 'declared', value: 4, by: 'brief' },
      meter: { type: 'unknown' },
      key: { type: 'declared', value: { tonic: 2, mode: 'minor' }, by: 'unrecorded' },
      genre: { type: 'declared', value: 'lo-fi', by: 'brief' },
      conform: 'keep',
    }
    expect(fragmentNamed('Lo-fi hip hop').metadata).toEqual({ ...brief, instrument: { type: 'unknown' } })
    expect(fragmentNamed('Lo-fi hip hop · instrumental').metadata).toEqual({
      ...brief,
      instrument: { type: 'declared', value: 'instrumental', by: 'unrecorded' },
    })
  })

  it('keeps a rendered song', () => {
    expect(fragmentNamed('Song · preview render').metadata).toEqual({ ...unknownMetadata, conform: 'keep' })
  })
})
