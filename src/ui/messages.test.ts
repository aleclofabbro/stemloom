import { describe, expect, it } from 'vitest'
import { explainRequestError } from './messages.ts'

describe('explainRequestError', () => {
  it("shows the generator's suggestion for a refused prompt", () => {
    expect(
      explainRequestError({ type: 'bad_prompt', message: 'Names an artist.', suggestion: 'A dreamy synth-pop song' }),
    ).toEqual({ title: 'The prompt was refused', detail: 'Names an artist. Suggestion: A dreamy synth-pop song' })
  })

  it('names exhausted credits', () => {
    expect(explainRequestError({ type: 'quota_exhausted', message: 'Quota exceeded.' }).title).toBe('Out of credits')
  })
})
