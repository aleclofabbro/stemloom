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

// The JSON part of a real reply of /v1/music/detailed (17 Dec 2026), for a 10 s lo-fi prompt.
const detailedJson = {
  composition_plan: {
    chunks: [
      {
        text: '[Main Groove]',
        duration_ms: 10000,
        positive_styles: ['90 BPM', 'dusty swung drums', 'A minor key', 'chill lo-fi hip hop beat'],
        negative_styles: [],
        context_adherence: 'high',
        conditioning_ref: null,
        condition_strength: null,
      },
    ],
  },
  song_metadata: {
    title: 'Dusty Keys',
    description: 'A warm and steady lo-fi hip hop groove in A minor.',
    genres: ['electronic', 'hip-hop'],
    languages: [],
    is_explicit: false,
  },
  words_timestamps: null,
  waveform_visual: null,
}

const boundary = '----boundary51f2e57d'

// A multipart/mixed reply as the API sends it: the JSON part, then the audio part.
const detailedReply = (json: string = JSON.stringify(detailedJson)) =>
  new Response(
    [
      `--${boundary}\r\nContent-Type: application/json\r\n\r\n${json}\r\n`,
      `--${boundary}\r\nContent-Type: audio/mpeg\r\nContent-Disposition: attachment; filename="music.mp3"\r\n\r\nID3 fake mp3\r\n`,
      `--${boundary}--\r\n`,
    ].join(''),
    { headers: { 'content-type': `multipart/mixed; boundary=${boundary}` } },
  )

const headerOf = (request: SentRequest | undefined, name: string) => new Headers(request?.init?.headers).get(name)

describe('composeSection', () => {
  it('posts the prompt to /v1/music/detailed with the key, model and format, and gives back the MP3 and what is said of it', async () => {
    const { fetch, sent } = fetchReplying(() => detailedReply())
    const result = await createElevenLabsGeneration({ apiKey: ' key-123 ', fetch }).composeSection(section)
    expect(result).toEqual({
      type: 'ok',
      value: {
        audio: { format: 'mp3', bytes: strToU8('ID3 fake mp3') },
        description: {
          from: 'detailed',
          title: 'Dusty Keys',
          description: 'A warm and steady lo-fi hip hop groove in A minor.',
          genres: ['electronic', 'hip-hop'],
          styles: ['90 BPM', 'dusty swung drums', 'A minor key', 'chill lo-fi hip hop beat'],
        },
      },
    })
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/music/detailed?output_format=mp3_44100_128')
    expect(headerOf(sent[0], 'xi-api-key')).toBe('key-123')
    expect(jsonSentIn(sent[0])).toEqual({
      prompt: 'calm piano',
      music_length_ms: 10_000,
      model_id: 'music_v2_5',
      force_instrumental: true,
    })
  })

  it('keeps the audio of a reply whose JSON part cannot be read, with nothing said of it', async () => {
    const { fetch } = fetchReplying(() => detailedReply('{not json'))
    const result = await createElevenLabsGeneration({ apiKey: 'k', fetch }).composeSection(section)
    expect(result).toEqual({ type: 'ok', value: { audio: { format: 'mp3', bytes: strToU8('ID3 fake mp3') }, description: undefined } })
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

  it('names a successful reply without its audio as unexpected', async () => {
    const replies = [
      () => new Response(null, { status: 200 }),
      () => jsonReply(200, { ok: true }),
      audioReply,
      () =>
        new Response(`--${boundary}\r\nContent-Type: application/json\r\n\r\n{}\r\n--${boundary}--`, {
          headers: { 'content-type': `multipart/mixed; boundary=${boundary}` },
        }),
    ]
    const results = await Promise.all(
      replies.map((reply) => createElevenLabsGeneration({ apiKey: 'k', fetch: fetchReplying(reply).fetch }).composeSection(section)),
    )
    expect(results.map((result) => (result.type === 'failed' ? result.error.type : result))).toEqual([
      'unexpected_response',
      'unexpected_response',
      'unexpected_response',
      'unexpected_response',
    ])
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

describe('uploadSong', () => {
  it('posts the mix as a file to /v1/music/upload and reads the song id from the JSON body', async () => {
    const { fetch, sent } = fetchReplying(() =>
      jsonReply(200, { song_id: 'abc_upload', composition_plan: null, words_timestamps: null, waveform_visual: null }),
    )
    const result = await createElevenLabsGeneration({ apiKey: 'key-123', fetch }).uploadSong({
      audio: { format: 'wav', bytes: strToU8('RIFF fake wav') },
    })
    expect(result).toEqual({ type: 'ok', value: { songId: 'abc_upload' } })
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/music/upload')
    expect(headerOf(sent[0], 'xi-api-key')).toBe('key-123')
    const body = sent[0]?.init?.body
    const file = body instanceof FormData ? body.get('file') : undefined
    expect(file instanceof File ? [file.name, file.type, file.size] : file).toEqual(['stemloom-mix.wav', 'audio/wav', 13])
  })

  it('names a reply without a song id, and a refusal of the plan', async () => {
    const generation = (reply: () => Response) =>
      createElevenLabsGeneration({ apiKey: 'key', fetch: fetchReplying(reply).fetch }).uploadSong({
        audio: { format: 'wav', bytes: strToU8('RIFF') },
      })
    expect(await generation(() => jsonReply(200, { composition_plan: null }))).toEqual({
      type: 'failed',
      error: { type: 'unexpected_response', status: 200, message: 'The upload gave back no song id.' },
    })
    expect(await generation(() => jsonReply(403, { detail: { status: 'forbidden', message: 'Enterprise only.' } }))).toEqual({
      type: 'failed',
      error: { type: 'not_available_on_plan', message: 'Enterprise only.' },
    })
  })
})

describe('renderSong', () => {
  const plan = {
    totalMs: 16_000,
    transitions: 1,
    leftJoints: [],
    chunks: [
      { type: 'kept', startMs: 0, endMs: 6_500 },
      {
        type: 'transition',
        startMs: 6_500,
        endMs: 9_500,
        text: '[Transition from Verse to Chorus]\n{instrumental break, drum fill}',
        styles: ['smooth transition', 'house', '120 bpm'],
        avoid: ['vocals'],
      },
      { type: 'kept', startMs: 9_500, endMs: 16_000 },
    ],
  } as const

  it('posts a composition plan to /v1/music: kept ranges of the upload around generated transitions, no conditioning', async () => {
    const { fetch, sent } = fetchReplying(audioReply)
    const result = await createElevenLabsGeneration({ apiKey: 'key', fetch }).renderSong({ songId: 'abc_upload', plan, seed: 7 })
    expect(result).toEqual({ type: 'ok', value: { format: 'mp3', bytes: strToU8('ID3 fake mp3') } })
    expect(sent[0]?.url).toBe('https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128')
    expect(jsonSentIn(sent[0])).toEqual({
      composition_plan: {
        chunks: [
          { song_id: 'abc_upload', range: { start_ms: 0, end_ms: 6_500 } },
          {
            text: '[Transition from Verse to Chorus]\n{instrumental break, drum fill}',
            duration_ms: 3_000,
            positive_styles: ['smooth transition', 'house', '120 bpm'],
            negative_styles: ['vocals'],
            context_adherence: 'high',
          },
          { song_id: 'abc_upload', range: { start_ms: 9_500, end_ms: 16_000 } },
        ],
      },
      model_id: 'music_v2_5',
      seed: 7,
    })
  })

  it('names a refused plan like a refused prompt, and spends nothing on a request it can tell is wrong', async () => {
    const refused = fetchReplying(() => jsonReply(400, { detail: { status: 'bad_composition_plan', message: 'Names an artist.' } }))
    expect(await createElevenLabsGeneration({ apiKey: 'key', fetch: refused.fetch }).renderSong({ songId: 'abc', plan, seed: 7 })).toEqual({
      type: 'failed',
      error: { type: 'bad_prompt', message: 'Names an artist.', suggestion: undefined },
    })
    const { fetch, sent } = fetchReplying(audioReply)
    const result = await createElevenLabsGeneration({ apiKey: 'key', fetch }).renderSong({ songId: 'abc', plan, seed: 1.5 })
    expect(result.type).toBe('failed')
    expect(sent).toHaveLength(0)
  })
})
