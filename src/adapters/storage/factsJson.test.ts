import { describe, expect, it } from 'vitest'
import { describePath } from './decode.ts'
import { decodeFacts } from './factsJson.ts'
import { sampleFacts } from './sampleProject.ts'

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('decodeFacts', () => {
  it('reads back the facts it wrote as JSON', () => {
    expect(decodeFacts(roundTrip(sampleFacts))).toEqual({ type: 'ok', value: roundTrip(sampleFacts) })
  })

  it('reads facts written before genres existed as of unknown genre', () => {
    const older = roundTrip(sampleFacts) as { fragment?: { metadata: { genre?: unknown } } }[]
    const first = older[0]?.fragment
    if (first !== undefined) delete first.metadata.genre
    const decoded = decodeFacts(older)
    const fact = decoded.type === 'ok' ? decoded.value[0] : undefined
    expect(fact?.type === 'fragment_imported' && fact.fragment.metadata.genre).toEqual({ type: 'unknown' })
  })

  it('says where a fact is wrong and what was expected', () => {
    const broken = roundTrip(sampleFacts) as { fragment?: { audio: { format: string } } }[]
    const first = broken[0]?.fragment
    if (first !== undefined) first.audio.format = 'flac'
    const decoded = decodeFacts(broken)
    expect(decoded.type === 'failed' && describePath(decoded.error.path)).toBe('[0].fragment.audio.format')
    expect(decoded.type === 'failed' && decoded.error.expected).toBe('one of mp3, wav')
  })

  it('reads renames, removals, compositions and section params that carry only what changed', () => {
    const facts = [
      { type: 'fragment_renamed', at: 't1', fragmentId: 'a', name: 'Sub' },
      { type: 'fragment_removed', at: 't2', fragmentId: 'a' },
      { type: 'song_composed', at: 't3', path: [{ sectionId: 's', trackId: 't' }], seed: 61 },
      { type: 'grid_edited', at: 't4', edit: { type: 'set_section_params', path: [], sectionId: 's', params: { bars: 8 } } },
    ]
    expect(decodeFacts(roundTrip(facts))).toEqual({ type: 'ok', value: facts })
  })

  it('refuses unknown kinds of fact', () => {
    const decoded = decodeFacts([{ type: 'song_deleted', at: 'now' }])
    expect(decoded.type === 'failed' && describePath(decoded.error.path)).toBe('[0].type')
  })

  it('refuses what is not a list of facts', () => {
    expect(decodeFacts({ facts: [] })).toEqual({ type: 'failed', error: { path: [], expected: 'an array' } })
  })
})
