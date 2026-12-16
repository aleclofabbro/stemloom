// A project saved before the metadata knew where each value came from: the
// facts written by that build, frozen in __fixtures__/facts-v1.json (a demo
// song with nested grids, two imported loops, a generated section and its
// stem, hand corrections, a rendered song, an undo and a redo), and how its
// song sounded then, in __fixtures__/facts-v1.sound.json. Whatever the facts
// become, these must still open, and sound the same.

import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { foldFacts, type Project } from '../../domain/facts.ts'
import type { Fragment } from '../../domain/fragment.ts'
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

  it('opens as a project file, with its audio', () => {
    const audio = Object.fromEntries(project().library.map(({ audio: { id, format } }) => [`audio/${id}.${format}`, strToU8(id)]))
    const file = zipSync({ 'facts.json': strToU8(JSON.stringify(savedFile)), ...audio })
    const read = readProjectFile(file)
    expect(read.type === 'ok' && foldFacts(read.value.facts).library).toEqual(project().library)
  })

  it('keeps what was known of a demo loop', () => {
    expect(fragmentNamed('Round bass').metadata).toEqual({
      bpm: { type: 'declared', bpm: 84, source: 'demo' },
      key: { type: 'declared', key: { tonic: 9, mode: 'minor' } },
      bars: 4,
      instrument: 'bass',
      genre: { type: 'declared', genre: 'lo-fi', source: 'demo' },
    })
  })

  it('keeps an import as corrected by hand', () => {
    expect(fragmentNamed('Drill 90BPM 4Bars Sub Loop Am').metadata).toEqual({
      bpm: { type: 'declared', bpm: 90, source: 'manual' },
      key: { type: 'declared', key: { tonic: 4, mode: 'minor' } },
      bars: 4,
      instrument: 'bass',
      genre: { type: 'declared', genre: 'drill', source: 'file_name' },
    })
  })

  it('keeps an import whose name gives no tempo', () => {
    expect(fragmentNamed('Warm Chords Loop Cmaj').metadata).toEqual({
      bpm: { type: 'unknown' },
      key: { type: 'declared', key: { tonic: 0, mode: 'major' } },
      bars: undefined,
      instrument: 'chords',
      genre: { type: 'unknown' },
    })
  })

  it('keeps a generated section and its stem', () => {
    const brief = {
      bpm: { type: 'declared', bpm: 90, source: 'brief' },
      key: { type: 'declared', key: { tonic: 2, mode: 'minor' } },
      bars: 4,
      genre: { type: 'declared', genre: 'lo-fi', source: 'brief' },
    }
    expect(fragmentNamed('Lo-fi hip hop').metadata).toEqual({ ...brief, instrument: undefined })
    expect(fragmentNamed('Lo-fi hip hop · instrumental').metadata).toEqual({ ...brief, instrument: 'instrumental' })
  })

  it('keeps a rendered song', () => {
    expect(fragmentNamed('Song · preview render').metadata).toEqual({
      bpm: { type: 'unknown' },
      key: { type: 'unknown' },
      bars: undefined,
      instrument: undefined,
      genre: { type: 'unknown' },
    })
  })
})
