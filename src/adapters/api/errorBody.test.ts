import { describe, expect, it } from 'vitest'
import { nameFailure, readErrorDetail } from './errorBody.ts'

const described = (detail: Record<string, unknown>) => ({ detail: { type: 'x', request_id: 'r1', ...detail } })

const failureOf = (status: number, body: unknown) => nameFailure({ status, detail: readErrorDetail(body) })

describe('nameFailure', () => {
  it('names an invalid key (body as returned by the live API)', () => {
    const body = described({ type: 'authentication_error', code: 'unauthorized', message: 'Invalid API key', status: 'invalid_api_key' })
    expect(failureOf(401, body)).toEqual({ type: 'invalid_key', message: 'Invalid API key' })
  })

  it('names a bad prompt and keeps the suggestion of the API', () => {
    const body = described({
      status: 'bad_prompt',
      message: 'The prompt mentions a copyrighted work.',
      data: { prompt_suggestion: 'An epic rock ballad with operatic harmonies' },
    })
    expect(failureOf(400, body)).toEqual({
      type: 'bad_prompt',
      message: 'The prompt mentions a copyrighted work.',
      suggestion: 'An epic rock ballad with operatic harmonies',
    })
  })

  it('names a bad prompt without a suggestion, whatever the status', () => {
    expect(failureOf(422, described({ code: 'bad_prompt' }))).toEqual({
      type: 'bad_prompt',
      message: 'bad_prompt',
      suggestion: undefined,
    })
  })

  it.each([
    [402, described({ code: 'insufficient_credits', message: 'No credits' })],
    [401, described({ status: 'quota_exceeded', message: 'No credits' })],
    [429, described({ code: 'daily_generation_limit_reached', message: 'No credits' })],
    [402, {}],
  ])('names an exhausted quota (%i)', (status, body) => {
    expect(failureOf(status, body).type).toBe('quota_exhausted')
  })

  it.each([
    ['rate_limit_exceeded', 'requests'],
    ['concurrent_limit_exceeded', 'concurrency'],
    ['system_busy', 'system_busy'],
    ['something_new', 'requests'],
  ])('names a 429 with code %s', (code, limit) => {
    expect(failureOf(429, described({ code, message: 'Slow down' }))).toEqual({
      type: 'rate_limited',
      limit,
      message: 'Slow down',
    })
  })

  it('names a feature missing from the plan', () => {
    const body = described({ type: 'authorization_error', code: 'feature_not_available', message: 'Upgrade' })
    expect(failureOf(403, body)).toEqual({ type: 'not_available_on_plan', message: 'Upgrade' })
  })

  it('names a validation error and lists the fields (FastAPI body of the live API)', () => {
    const body = {
      detail: [
        { type: 'missing', loc: ['body', 'file'], msg: 'Field required', input: null },
        { type: 'literal_error', loc: ['body', 'stem_variation_id'], msg: 'Input should be two_stems_v1', input: 'x' },
      ],
    }
    expect(failureOf(422, body)).toEqual({
      type: 'invalid_request',
      message: 'file: Field required; stem_variation_id: Input should be two_stems_v1',
    })
  })

  it('names a server failure', () => {
    expect(failureOf(503, described({ code: 'maintenance', message: 'Back soon' }))).toEqual({
      type: 'service_unavailable',
      status: 503,
      message: 'Back soon',
    })
  })

  it('falls back on the status when the body is not readable', () => {
    expect(failureOf(401, undefined)).toEqual({ type: 'invalid_key', message: 'HTTP 401' })
    expect(failureOf(418, 'teapot')).toEqual({ type: 'unexpected_response', status: 418, message: 'HTTP 418' })
  })

  it('reads a plain string detail', () => {
    expect(failureOf(400, { detail: 'Bad things' })).toEqual({ type: 'invalid_request', message: 'Bad things' })
  })
})
