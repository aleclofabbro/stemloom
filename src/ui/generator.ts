// Which generator the app uses: ElevenLabs with the user's key, or (only in
// development, when switched on) the fake one. Without either, generation
// waits for a key and says so.

import { useMemo } from 'preact/hooks'
import { createElevenLabsGeneration } from '../adapters/api/elevenLabsGeneration.ts'
import { createFakeGeneration } from '../adapters/api/fakeGeneration.ts'
import type { SongRenderer } from '../domain/fragment.ts'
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

/** Who renders a song: the generator at hand, and what its result is to be called. */
export type SongRendering = { readonly port: GenerationPort; readonly renderer: SongRenderer }

/**
 * A render can always be tried: with a key it is ElevenMusic's; without one,
 * or with the fake generator, it is the free preview, which gives back the
 * mix faded at the joints and is named as such wherever it shows.
 */
export const songRenderingOf = (generator: Generator): SongRendering => {
  if (generator.type === 'needs_key') return { port: previewGeneration, renderer: 'preview' }
  return { port: generator.port, renderer: generator.source === 'elevenlabs' ? 'elevenmusic' : 'preview' }
}

// Slow enough for its steps to be read.
const previewGeneration = createFakeGeneration({ delayMs: 700 })
