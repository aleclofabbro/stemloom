import { describe, expect, it } from 'vitest'
import { unknownMetadata, type Fragment, type FragmentMetadata, type FragmentOrigin } from './fragment.ts'
import { kindOf } from './fragmentKind.ts'
import { declared } from './known.ts'

type FragmentInput = {
  readonly seconds: number
  readonly metadata?: Partial<FragmentMetadata>
  readonly origin?: FragmentOrigin
}

const fragment = ({ seconds, metadata = {}, origin = { type: 'imported', fileName: 'x.wav' } }: FragmentInput): Fragment => ({
  id: 'f',
  name: 'f',
  origin,
  audio: { id: 'audio-f', format: 'wav', audibleSeconds: seconds },
  metadata: { ...unknownMetadata, ...metadata },
  addedAt: '2026-12-13T10:00:00Z',
  tags: [],
})

const by = 'user'

describe('kindOf', () => {
  it('reads a length of unknown tempo at 120 BPM: a bar to 16 bars is a loop', () => {
    expect(kindOf(fragment({ seconds: 0.4 }))).toBe('one_shot')
    expect(kindOf(fragment({ seconds: 2 }))).toBe('loop')
    expect(kindOf(fragment({ seconds: 32 }))).toBe('loop')
    expect(kindOf(fragment({ seconds: 120 }))).toBe('long')
  })

  it('reads a declared tempo: the bars the fragment lasts at it', () => {
    expect(kindOf(fragment({ seconds: 10.67, metadata: { bpm: declared({ value: 90, by }) } }))).toBe('loop')
    expect(kindOf(fragment({ seconds: 0.25, metadata: { bpm: declared({ value: 90, by }) } }))).toBe('one_shot')
    expect(kindOf(fragment({ seconds: 90, metadata: { bpm: declared({ value: 90, by }) } }))).toBe('long')
  })

  it('reads declared bars: a loop when they give a tempo a loop has', () => {
    expect(kindOf(fragment({ seconds: 10.67, metadata: { bars: declared({ value: 4, by }) } }))).toBe('loop')
    expect(kindOf(fragment({ seconds: 0.1, metadata: { bars: declared({ value: 1, by }) } }))).toBe('one_shot')
  })

  it('calls a rendered song long, whatever its length', () => {
    const origin: FragmentOrigin = { type: 'rendered_song', from: 'Song', renderer: 'preview', seed: 1, transitions: 0 }
    expect(kindOf(fragment({ seconds: 8, origin, metadata: { bpm: declared({ value: 120, by: 'grid' }) } }))).toBe('long')
  })

  it('calls silence a one-shot: nothing to loop', () => {
    expect(kindOf(fragment({ seconds: 0 }))).toBe('one_shot')
  })
})
