import { describe, expect, it } from 'vitest'
import { checkComposeSection, checkGenerateLoop, checkSeparateStems } from './generation.ts'

const errorTypeOf = (result: { readonly type: string; readonly error?: { readonly type: string } }) =>
  result.error?.type ?? result.type

describe('checkComposeSection', () => {
  it.each([
    [{ prompt: 'piano', durationMs: 10_000, instrumental: true }, 'ok'],
    [{ prompt: '  ', durationMs: 10_000, instrumental: true }, 'invalid_request'],
    [{ prompt: 'piano', durationMs: 2_999, instrumental: true }, 'invalid_request'],
    [{ prompt: 'piano', durationMs: 600_001, instrumental: true }, 'invalid_request'],
    [{ prompt: 'piano', durationMs: 10_000.5, instrumental: true }, 'invalid_request'],
  ])('%j → %s', (request, outcome) => {
    expect(errorTypeOf(checkComposeSection(request))).toBe(outcome)
  })
})

describe('checkGenerateLoop', () => {
  it.each([
    [{ description: 'drums', durationSeconds: 0.5, promptInfluence: 0 }, 'ok'],
    [{ description: 'drums', durationSeconds: 30, promptInfluence: 1 }, 'ok'],
    [{ description: '', durationSeconds: 4, promptInfluence: 0.3 }, 'invalid_request'],
    [{ description: 'drums', durationSeconds: 0.4, promptInfluence: 0.3 }, 'invalid_request'],
    [{ description: 'drums', durationSeconds: Number.NaN, promptInfluence: 0.3 }, 'invalid_request'],
    [{ description: 'drums', durationSeconds: 4, promptInfluence: 1.1 }, 'invalid_request'],
  ])('%j → %s', (request, outcome) => {
    expect(errorTypeOf(checkGenerateLoop(request))).toBe(outcome)
  })
})

describe('checkSeparateStems', () => {
  it('refuses empty audio', () => {
    const empty = checkSeparateStems({ audio: { format: 'mp3', bytes: new Uint8Array() }, variant: 'two_stems_v1' })
    expect(errorTypeOf(empty)).toBe('invalid_request')
  })
})
