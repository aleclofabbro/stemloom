import { describe, expect, it } from 'vitest'
import { describePath } from './decode.ts'
import { decodeFacts } from './factsJson.ts'
import { sampleFacts } from './sampleProject.ts'

const roundTrip = (value: unknown): unknown => JSON.parse(JSON.stringify(value))

describe('decodeFacts', () => {
  it('reads back the facts it wrote as JSON', () => {
    expect(decodeFacts(roundTrip(sampleFacts))).toEqual({ type: 'ok', value: roundTrip(sampleFacts) })
  })

  it('reads metadata written in the first shape into today\'s', () => {
    const v1 = {
      type: 'demo_loop_added',
      at: 't',
      fragment: {
        id: 'a',
        name: 'A',
        audio: { id: 'a', format: 'wav', audibleSeconds: 4 },
        metadata: { bpm: { type: 'declared', bpm: 120, source: 'demo' }, key: { type: 'unknown' }, bars: 2 },
      },
    }
    const decoded = decodeFacts([v1])
    const fact = decoded.type === 'ok' ? decoded.value[0] : undefined
    expect(fact?.type === 'demo_loop_added' && fact.fragment.metadata).toEqual({
      bpm: { type: 'declared', value: 120, by: 'demo' },
      bars: { type: 'declared', value: 2, by: 'demo' },
      meter: { type: 'unknown' },
      key: { type: 'unknown' },
      instrument: { type: 'unknown' },
      genre: { type: 'unknown' },
      // Written before a loop could be stretched to its bars: kept as it was cut.
      conform: 'keep',
    })
  })

  it('reads a demo loop written before tags with none', () => {
    const decoded = decodeFacts([
      {
        type: 'demo_loop_added',
        at: 't',
        fragment: {
          id: 'a',
          name: 'A',
          audio: { id: 'a', format: 'wav', audibleSeconds: 4 },
          metadata: { bpm: { type: 'declared', bpm: 120, source: 'demo' }, key: { type: 'unknown' }, bars: 2 },
        },
      },
    ])
    const fact = decoded.type === 'ok' ? decoded.value[0] : undefined
    expect(fact?.type === 'demo_loop_added' && fact.tags).toEqual([])
  })

  it('reads a correction of the first version as a description of every field', () => {
    const corrected = {
      type: 'fragment_metadata_corrected',
      at: 't',
      fragmentId: 'a',
      metadata: { bpm: { type: 'declared', bpm: 70, source: 'manual' }, key: { type: 'unknown' }, bars: 4, instrument: 'keys' },
    }
    expect(decodeFacts([corrected])).toEqual({
      type: 'ok',
      value: [
        {
          type: 'fragment_described',
          at: 't',
          fragmentId: 'a',
          patch: {
            bpm: { type: 'declared', value: 70, by: 'user' },
            bars: { type: 'declared', value: 4, by: 'user' },
            meter: { type: 'unknown' },
            key: { type: 'unknown' },
            instrument: { type: 'declared', value: 'keys', by: 'unrecorded' },
            genre: { type: 'unknown' },
            conform: 'keep',
          },
        },
      ],
    })
  })

  it('reads tags put on and taken off, and colours picked for them', () => {
    const tags = [
      { type: 'fragment_tags_changed', at: 't', fragmentIds: ['a', 'b'], add: ['pack/vol1'], remove: ['old'] },
      { type: 'tag_styled', at: 't', tag: 'pack/vol1', color: 3 },
    ]
    expect(decodeFacts(tags)).toEqual({ type: 'ok', value: tags })
    expect(decodeFacts([{ ...tags[1], color: 9 }]).type).toBe('failed')
  })

  it('reads collections saved and removed, a tempo range open at the top included', () => {
    const filter = {
      genre: 'lo-fi',
      bpmRange: { min: 80, max: Number.POSITIVE_INFINITY },
      tags: { all: ['dark'], any: [], none: ['vocals'] },
      meter: { beats: 6, unit: 8 },
      kind: 'loop',
    }
    const facts = [
      { type: 'filter_saved', at: 't', name: 'Dark lo-fi', filter },
      { type: 'filter_removed', at: 't', name: 'Dark lo-fi' },
    ]
    expect(decodeFacts(roundTrip(facts))).toEqual({ type: 'ok', value: facts })
    expect(decodeFacts([{ ...facts[0], filter: { kind: 'song' } }]).type).toBe('failed')
  })

  it('reads an import written before tags as one without, and one after with its own', () => {
    const imported = {
      type: 'fragment_imported',
      at: 't',
      fileName: 'a.wav',
      fragment: { id: 'a', name: 'A', audio: { id: 'a', format: 'wav', audibleSeconds: 4 }, metadata: { bpm: { type: 'unknown' }, key: { type: 'unknown' } } },
    }
    const tagsOf = (value: unknown) => {
      const decoded = decodeFacts([value])
      const fact = decoded.type === 'ok' ? decoded.value[0] : undefined
      return fact?.type === 'fragment_imported' ? fact.tags : undefined
    }
    expect(tagsOf(imported)).toEqual([])
    expect(tagsOf({ ...imported, tags: ['pack/vol1'] })).toEqual(['pack/vol1'])
  })

  it('reads a description that carries only what changed', () => {
    const described = { type: 'fragment_described', at: 't', fragmentId: 'a', patch: { genre: { type: 'unknown' } } }
    expect(decodeFacts([described])).toEqual({ type: 'ok', value: [described] })
    const conformed = { ...described, patch: { conform: 'stretch' } }
    expect(decodeFacts([conformed])).toEqual({ type: 'ok', value: [conformed] })
  })

  it('keeps as cut the loops of metadata written before they could be stretched, and reads the choice after', () => {
    const metadata = {
      bpm: { type: 'declared', value: 90, by: 'file_name' },
      bars: { type: 'declared', value: 4, by: 'file_name' },
      meter: { type: 'unknown' },
      key: { type: 'unknown' },
      instrument: { type: 'unknown' },
      genre: { type: 'unknown' },
    }
    const imported = (written: object) => ({
      type: 'fragment_imported',
      at: 't',
      fileName: 'a.wav',
      fragment: { id: 'a', name: 'a', audio: { id: 'x', format: 'wav', audibleSeconds: 11.2 }, metadata: written },
    })
    const conformOf = (written: object) => {
      const decoded = decodeFacts([imported(written)])
      const fact = decoded.type === 'ok' ? decoded.value[0] : undefined
      return fact?.type === 'fragment_imported' ? fact.fragment.metadata.conform : undefined
    }
    expect(conformOf(metadata)).toBe('keep')
    expect(conformOf({ ...metadata, conform: 'stretch' })).toBe('stretch')
    expect(decodeFacts([imported({ ...metadata, conform: 'squash' })]).type).toBe('failed')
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

  it('reads the tempo and key of a section written before they were inherited as its own', () => {
    const am = { type: 'declared', key: { tonic: 9, mode: 'minor' } }
    const added = { type: 'add_section', path: [], sectionId: 's', params: { name: 'Verse', bars: 4, tempo: { bpm: 84 }, key: am } }
    const changed = { type: 'set_section_params', path: [], sectionId: 's', params: { tempo: { bpm: 90 }, key: { type: 'unknown' } } }
    const decoded = decodeFacts([
      { type: 'grid_edited', at: 't1', edit: added },
      { type: 'grid_edited', at: 't2', edit: changed },
    ])
    expect(decoded.type === 'ok' && decoded.value.map((fact) => fact.type === 'grid_edited' && fact.edit)).toEqual([
      { ...added, params: { name: 'Verse', bars: 4, tempo: { type: 'own', value: { bpm: 84 } }, key: { type: 'own', value: am } } },
      { ...changed, params: { tempo: { type: 'own', value: { bpm: 90 } }, key: { type: 'own', value: { type: 'unknown' } } } },
    ])
  })

  it('reads tempo and key, own or inherited, of sections and grids', () => {
    const facts = [
      {
        type: 'grid_edited',
        at: 't1',
        edit: { type: 'set_grid_params', path: [], params: { tempo: { type: 'own', value: { bpm: 96 } }, key: { type: 'own', value: { type: 'unknown' } } } },
      },
      { type: 'grid_edited', at: 't2', edit: { type: 'set_grid_params', path: [{ sectionId: 's', trackId: 't' }], params: { key: { type: 'inherited' } } } },
      {
        type: 'grid_edited',
        at: 't3',
        edit: { type: 'add_section', path: [], sectionId: 's', params: { name: 'A', bars: 4, tempo: { type: 'inherited' }, key: { type: 'inherited' } } },
      },
    ]
    expect(decodeFacts(roundTrip(facts))).toEqual({ type: 'ok', value: facts })
  })

  it('reads tweaks of cells and of clips', () => {
    const facts = [
      {
        type: 'grid_edited',
        at: '2026-12-17T01:00:00Z',
        edit: { type: 'set_cell_tweak', path: [], sectionId: 's', trackId: 't', tweak: { semitones: 2, pitch: 'keep', time: 'half', gainDb: -3 } },
      },
      { type: 'clip_tweaked', at: '2026-12-17T01:00:01Z', fragmentId: 'f', tweak: { gainDb: 1.5, formants: true } },
    ]
    expect(decodeFacts(roundTrip(facts))).toEqual({ type: 'ok', value: facts })
    const wrong = [{ ...facts[1], tweak: { gainDb: 0, formants: 'yes' } }]
    expect(decodeFacts(wrong).type).toBe('failed')
  })

  it('reads what the generator said of a section', () => {
    const facts = [
      {
        type: 'fragment_api_described',
        at: '2026-12-17T01:00:00Z',
        fragmentId: 'f',
        from: 'detailed',
        title: 'Dusty Keys',
        description: 'A warm groove.',
        genres: ['electronic', 'hip-hop'],
        styles: ['90 BPM', 'A minor key'],
      },
    ]
    expect(decodeFacts(roundTrip(facts))).toEqual({ type: 'ok', value: facts })
    expect(decodeFacts([{ ...facts[0], genres: 'hip-hop' }]).type).toBe('failed')
  })

  it('refuses unknown kinds of fact', () => {
    const decoded = decodeFacts([{ type: 'song_deleted', at: 'now' }])
    expect(decoded.type === 'failed' && describePath(decoded.error.path)).toBe('[0].type')
  })

  it('refuses what is not a list of facts', () => {
    expect(decodeFacts({ facts: [] })).toEqual({ type: 'failed', error: { path: [], expected: 'an array' } })
  })
})
