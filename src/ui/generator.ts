// Which generator the app uses: ElevenLabs with the user's key, or (only in
// development, when switched on) the fake one. Without either, generation
// waits for a key and says so.

import { useMemo } from 'preact/hooks'
import { createElevenLabsGeneration } from '../adapters/api/elevenLabsGeneration.ts'
import type { GenerationPort } from '../domain/generation.ts'
import { createDevFake, type FakeSetting } from './dev/devFake.ts'
import type { ApiKeyState } from './key/useApiKey.ts'

export type Generator =
  | { readonly type: 'ready'; readonly port: GenerationPort; readonly source: 'elevenlabs' | 'fake' }
  | { readonly type: 'needs_key' }

export type GeneratorInput = { readonly apiKey: ApiKeyState; readonly fake: FakeSetting }

export const useGenerator = ({ apiKey, fake }: GeneratorInput): Generator =>
  useMemo(() => generatorFor({ apiKey, fake }), [apiKey, fake])

const generatorFor = ({ apiKey, fake }: GeneratorInput): Generator => {
  if (import.meta.env.DEV && fake.type === 'on')
    return { type: 'ready', port: createDevFake(fake.failure), source: 'fake' }
  if (apiKey.type === 'none') return { type: 'needs_key' }
  return {
    type: 'ready',
    port: createElevenLabsGeneration({ apiKey: apiKey.key, fetch: globalThis.fetch.bind(globalThis) }),
    source: 'elevenlabs',
  }
}

export const needsKeyReason = 'Enter an ElevenLabs API key (top right) to generate.'
