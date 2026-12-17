import { describe, expect, it } from 'vitest'
import { unknownMetadata, type FragmentMetadata } from './fragment.ts'
import { estimatedFromDescription, proposedNameOf, proposedTagsOf, type GeneratorDescription } from './generatorDescription.ts'
import { declared } from './known.ts'

const description: GeneratorDescription = {
  from: 'detailed',
  title: 'Dusty Keys',
  description: 'A warm groove.',
  genres: ['electronic', 'hip-hop'],
  styles: ['90 BPM', 'dusty swung drums', 'A minor key'],
}

describe('estimatedFromDescription', () => {
  it('estimates the genre (likely), and the tempo and key its styles name (a rough guess)', () => {
    expect(estimatedFromDescription({ metadata: unknownMetadata, description })).toEqual({
      ...unknownMetadata,
      genre: { type: 'estimated', value: 'electronic', by: 'api', confidence: 'medium' },
      bpm: { type: 'estimated', value: 90, by: 'api', confidence: 'low' },
      key: { type: 'estimated', value: { tonic: 9, mode: 'minor' }, by: 'api', confidence: 'low' },
    })
  })

  it('never takes the place of what is declared', () => {
    const metadata: FragmentMetadata = {
      ...unknownMetadata,
      genre: declared({ value: 'lo-fi', by: 'brief' }),
      bpm: declared({ value: 92, by: 'brief' }),
      key: declared({ value: { tonic: 0, mode: 'major' }, by: 'brief' }),
    }
    expect(estimatedFromDescription({ metadata, description })).toEqual(metadata)
  })

  it('estimates no tempo or key from styles that name several, or none', () => {
    const vague = { ...description, styles: ['90 BPM', 'double-time 180 BPM', 'C major key', 'A minor key'] }
    const metadata = estimatedFromDescription({ metadata: unknownMetadata, description: vague })
    expect([metadata.bpm, metadata.key]).toEqual([{ type: 'unknown' }, { type: 'unknown' }])
  })
})

describe('proposedTagsOf', () => {
  it('proposes the genres as tags, but the fragment genre and the tags it has', () => {
    const genre = { type: 'estimated', value: 'electronic', by: 'api', confidence: 'medium' } as const
    expect(proposedTagsOf({ description, genre, tags: [] })).toEqual(['hip hop'])
    expect(proposedTagsOf({ description, genre: declared({ value: 'lo-fi', by: 'brief' }), tags: ['hip hop'] })).toEqual(['electronic'])
  })

  it('proposes nothing without a description', () => {
    expect(proposedTagsOf({ description: undefined, genre: { type: 'unknown' }, tags: [] })).toEqual([])
  })
})

describe('proposedNameOf', () => {
  it('proposes the title, unless it is the name already or blank', () => {
    expect(proposedNameOf({ description, name: 'Lo-fi' })).toBe('Dusty Keys')
    expect(proposedNameOf({ description, name: 'Dusty Keys' })).toBeUndefined()
    expect(proposedNameOf({ description: { ...description, title: ' ' }, name: 'Lo-fi' })).toBeUndefined()
  })
})
