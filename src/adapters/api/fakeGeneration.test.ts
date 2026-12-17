import { describe, expect, it } from 'vitest'
import { wavDurationSeconds } from '../audio/wav.ts'
import { bpmIn, createFakeGeneration } from './fakeGeneration.ts'

describe('createFakeGeneration', () => {
  const fake = createFakeGeneration()

  it('composes a WAV section of the asked length', async () => {
    const result = await fake.composeSection({ prompt: 'calm piano', durationMs: 10_000, instrumental: true })
    expect(result.type).toBe('ok')
    if (result.type !== 'ok') return
    expect(result.value.audio.format).toBe('wav')
    expect(wavDurationSeconds(result.value.audio.bytes)).toBeCloseTo(10, 3)
  })

  it('says of a section what the real generator says: a title, genres, and the tempo and key asked as styles', async () => {
    const result = await fake.composeSection({ prompt: 'Lo-fi groove at 90 BPM in A minor', durationMs: 5_000, instrumental: true })
    expect(result.type === 'ok' ? result.value.description : result).toMatchObject({
      from: 'detailed',
      title: 'Fake Groove',
      genres: ['electronic', 'hip-hop'],
      styles: ['90 BPM', 'A minor key', 'steady loopable arrangement'],
    })
  })

  it('generates a click loop of the asked length', async () => {
    const result = await fake.generateLoop({ description: 'drums, 90 BPM', durationSeconds: 10.667, promptInfluence: 0.5 })
    expect(result.type === 'ok' ? wavDurationSeconds(result.value.bytes) : result).toBeCloseTo(10.667, 3)
  })

  it('separates into the stems of the variant', async () => {
    const section = await fake.composeSection({ prompt: 'song', durationMs: 3_000, instrumental: false })
    if (section.type !== 'ok') throw new Error('the fake section failed')
    const two = await fake.separateStems({ audio: section.value.audio, variant: 'two_stems_v1' })
    const six = await fake.separateStems({ audio: section.value.audio, variant: 'six_stems_v1' })
    expect(two.type === 'ok' ? two.value.map(({ name }) => name) : two).toEqual(['vocals', 'instrumental'])
    expect(six.type === 'ok' ? six.value.length : six).toBe(6)
  })

  it('checks requests like the real generator', async () => {
    const result = await fake.generateLoop({ description: 'drums', durationSeconds: 31, promptInfluence: 0.5 })
    expect(result.type === 'failed' ? result.error.type : result).toBe('invalid_request')
  })

  it('fails with the error it was given, on that operation only', async () => {
    const failing = createFakeGeneration({
      failures: { composeSection: { type: 'bad_prompt', message: 'No band names', suggestion: 'A rock ballad' } },
    })
    expect(await failing.composeSection({ prompt: 'like Queen', durationMs: 5_000, instrumental: true })).toEqual({
      type: 'failed',
      error: { type: 'bad_prompt', message: 'No band names', suggestion: 'A rock ballad' },
    })
    expect((await failing.generateLoop({ description: 'drums', durationSeconds: 2, promptInfluence: 0.3 })).type).toBe('ok')
  })
})

describe('bpmIn', () => {
  it('reads the tempo written in a description', () => {
    expect(bpmIn('Drum loop, 90 BPM, 4 bars')).toBe(90)
    expect(bpmIn('lofi at 72.5bpm')).toBe(72.5)
    expect(bpmIn('no tempo here')).toBeUndefined()
  })
})
