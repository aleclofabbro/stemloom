// Development only: the fake generator instead of ElevenLabs, so the whole
// flow runs without a key and without spending credits, and can be told to
// fail like the real API. Every use sits behind import.meta.env.DEV, so the
// production build drops this module and the fake client with it.

import { createFakeGeneration } from '../../adapters/api/fakeGeneration.ts'
import type { GenerationError, GenerationPort } from '../../domain/generation.ts'

export const fakeFailures = {
  none: undefined,
  bad_prompt: {
    type: 'bad_prompt',
    message: 'The prompt names a copyrighted artist.',
    suggestion: 'A dreamy synth-pop track with airy vocals',
  },
  quota_exhausted: { type: 'quota_exhausted', message: 'You have run out of credits.' },
  invalid_key: { type: 'invalid_key', message: 'Invalid API key.' },
  not_available_on_plan: { type: 'not_available_on_plan', message: 'This feature is not included in your plan.' },
  rate_limited: { type: 'rate_limited', limit: 'concurrency', message: 'Too many concurrent requests.' },
  network: { type: 'network', message: 'Failed to fetch.' },
} as const satisfies Readonly<Record<string, GenerationError | undefined>>

export type FakeFailure = keyof typeof fakeFailures

export type FakeSetting = { readonly type: 'off' } | { readonly type: 'on'; readonly failure: FakeFailure }

/** On by default in development: no real call unless switched off on purpose. */
export const initialFakeSetting: FakeSetting = import.meta.env.DEV ? { type: 'on', failure: 'none' } : { type: 'off' }

export const createDevFake = (failure: FakeFailure): GenerationPort => {
  const error = fakeFailures[failure]
  return createFakeGeneration({
    delayMs: 1500,
    failures: error === undefined ? {} : { composeSection: error, generateLoop: error, separateStems: error, uploadSong: error, renderSong: error },
  })
}
