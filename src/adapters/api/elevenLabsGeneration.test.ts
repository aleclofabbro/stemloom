import { strToU8, zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { createElevenLabsGeneration } from './elevenLabsGeneration.ts'
import type { Fetch } from './http.ts'

type SentRequest = { readonly url: string; readonly init: RequestInit | undefined }

// A fetch that answers every call with the same reply and remembers the requests.
const fetchReplying = (reply: () => Response) => {
  const sent: SentRequest[] = []
  const fetch: Fetch = (input, init) => {
    sent.push({ url: urlOf(input), init })
    return Promise.resolve(reply())
  }
  return { fetch, sent }
}

const urlOf = (input: Parameters<Fetch>[0]): string => {
  if (typeof input === 'string') return input
  return input instanceof URL ? input.href : input.url
}

const jsonSentIn = (request: SentRequest | undefined): unknown => {
  const body = request?.init?.body
  return typeof body === 'string' ? JSON.parse(body) : body
}

const audioReply = () => new Response(strToU8('ID3 fake mp3'), { headers: { 'content-type': 'audio/mpeg' } })

const jsonReply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const section = { prompt: 'calm piano', durationMs: 10_000, instrumental: true }

const headerOf = (request: SentRequest | undefined, name: string) => new Headers(request?.init?.headers).get(name)

describe('composeSection', () => {
  it('posts the prompt to /v1/music with the key, model and format, and gives back MP3', async () => {
    const { fetch, sent } = fetchReplying(audioReply)
    const result = await createElevenLabsGeneration({ apiKey: ' key-123 ', fetch }).composeSection(section)
    expect(result).toEqual({ type: 'ok', value: { format: 'mp3', bytes: strToU8('ID3 fake mp3') } })
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128')
    expect(headerOf(sent[0], 'xi-api-key')).toBe('key-123')
    expect(jsonSentIn(sent[0])).toEqual({
      prompt: 'calm piano',
      music_length_ms: 10_000,
      model_id: 'music_v2_5',
      force_instrumental: true,
    })
  })

  it('fails without a key, and calls nothing', async () => {
    const { fetch, sent } = fetchReplying(audioReply)
    for (const apiKey of [undefined, '', '   ']) {
      expect(await createElevenLabsGeneration({ apiKey, fetch }).composeSection(section)).toEqual({
        type: 'failed',
        error: { type: 'missing_key' },
      })
    }
    expect(sent).toHaveLength(0)
  })

  it('rejects a duration out of range before spending a call', async () => {
    const { fetch, sent } = fetchReplying(audioReply)
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).composeSection({ ...section, durationMs: 1_000 })
    expect(result.type === 'failed' ? result.error.type : result).toBe('invalid_request')
    expect(sent).toHaveLength(0)
  })

  it('gives back the bad prompt suggestion', async () => {
    const { fetch } = fetchReplying(() =>
      jsonReply(400, { detail: { status: 'bad_prompt', message: 'No artists', data: { prompt_suggestion: 'A ballad' } } }),
    )
    expect(await createElevenLabsGeneration({ apiKey: 'k', fetch }).composeSection(section)).toEqual({
      type: 'failed',
      error: { type: 'bad_prompt', message: 'No artists', suggestion: 'A ballad' },
    })
  })

  it('names a network failure instead of throwing', async () => {
    const fetch: Fetch = () => Promise.reject(new TypeError('Failed to fetch'))
    expect(await createElevenLabsGeneration({ apiKey: 'k', fetch }).composeSection(section)).toEqual({
      type: 'failed',
      error: { type: 'network', message: 'Failed to fetch' },
    })
  })

  it('names a successful reply without a file as unexpected', async () => {
    const empty = fetchReplying(() => new Response(null, { status: 200 }))
    const json = fetchReplying(() => jsonReply(200, { ok: true }))
    const [emptyResult, jsonResult] = await Promise.all([
      createElevenLabsGeneration({ apiKey: 'k', fetch: empty.fetch }).composeSection(section),
      createElevenLabsGeneration({ apiKey: 'k', fetch: json.fetch }).composeSection(section),
    ])
    expect(emptyResult.type === 'failed' ? emptyResult.error.type : emptyResult).toBe('unexpected_response')
    expect(jsonResult.type === 'failed' ? jsonResult.error.type : jsonResult).toBe('unexpected_response')
  })

  it('names a non-JSON error body by its status', async () => {
    const { fetch } = fetchReplying(() => new Response('<html>Bad gateway</html>', { status: 502 }))
    expect(await createElevenLabsGeneration({ apiKey: 'k', fetch }).composeSection(section)).toEqual({
      type: 'failed',
      error: { type: 'service_unavailable', status: 502, message: 'HTTP 502' },
    })
  })
})

describe('generateLoop', () => {
  it('posts a looping sound effect to /v1/sound-generation', async () => {
    const { fetch, sent } = fetchReplying(audioReply)
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).generateLoop({
      description: 'Drum groove, 90 BPM, 4 bars',
      durationSeconds: 10.67,
      promptInfluence: 0.6,
    })
    expect(result.type).toBe('ok')
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128')
    expect(jsonSentIn(sent[0])).toEqual({
      text: 'Drum groove, 90 BPM, 4 bars',
      loop: true,
      duration_seconds: 10.67,
      prompt_influence: 0.6,
      model_id: 'eleven_text_to_sound_v2',
    })
  })

  it('names a 429 without a wait time', async () => {
    const { fetch } = fetchReplying(() => jsonReply(429, { detail: { code: 'concurrent_limit_exceeded', message: 'Wait' } }))
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).generateLoop({
      description: 'rain',
      durationSeconds: 4,
      promptInfluence: 0.3,
    })
    expect(result).toEqual({ type: 'failed', error: { type: 'rate_limited', limit: 'concurrency', message: 'Wait' } })
  })
})

describe('separateStems', () => {
  const audio = { format: 'mp3', bytes: strToU8('ID3 section') } as const

  it('sends the audio as multipart and opens the zip of stems', async () => {
    const zip = zipSync({ 'vocals.mp3': strToU8('v'), 'instrumental.mp3': strToU8('i') })
    const { fetch, sent } = fetchReplying(() => new Response(zip, { headers: { 'content-type': 'application/zip' } }))
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).separateStems({ audio, variant: 'two_stems_v1' })
    expect(result.type === 'ok' ? result.value.map(({ name }) => name) : result).toEqual(['vocals', 'instrumental'])
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/music/stem-separation?output_format=mp3_44100_128')
    const form = sent[0]?.init?.body
    expect(form).toBeInstanceOf(FormData)
    if (!(form instanceof FormData)) return
    expect(form.get('stem_variation_id')).toBe('two_stems_v1')
    const file = form.get('file')
    expect(file instanceof Blob ? [file.type, file.size] : file).toEqual(['audio/mpeg', 11])
    expect(headerOf(sent[0], 'content-type')).toBeNull()
  })

  it('names a reply that is not a zip as unexpected', async () => {
    const { fetch } = fetchReplying(() => new Response(strToU8('not a zip'), { headers: { 'content-type': 'application/zip' } }))
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).separateStems({ audio, variant: 'six_stems_v1' })
    expect(result.type === 'failed' ? result.error.type : result).toBe('unexpected_response')
  })

  it('names a feature missing from the plan', async () => {
    const { fetch } = fetchReplying(() =>
      jsonReply(403, { detail: { type: 'authorization_error', code: 'feature_not_available', message: 'Upgrade' } }),
    )
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).separateStems({ audio, variant: 'two_stems_v1' })
    expect(result).toEqual({ type: 'failed', error: { type: 'not_available_on_plan', message: 'Upgrade' } })
  })
})
