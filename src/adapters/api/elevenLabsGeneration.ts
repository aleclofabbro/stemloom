// The generation port on the ElevenLabs API, called straight from the browser
// with the user's own key (CORS is open on these endpoints). The key comes in
// as a parameter: this module reads no global state.
//
// Contracts checked on the API reference, 13 Dec 2026:
//   POST /v1/music                  JSON {prompt, music_length_ms, model_id, force_instrumental}
//   POST /v1/sound-generation       JSON {text, loop, duration_seconds, prompt_influence, model_id}
//   POST /v1/music/stem-separation  multipart {file, stem_variation_id} -> zip
// All three take ?output_format=. It is always explicit: for v2 music models
// "auto" means mp3_48000_192, and 192 kbps needs the Creator plan or above.

import {
  checkComposeSection,
  checkGenerateLoop,
  checkSeparateStems,
  type AudioData,
  type ComposeSectionRequest,
  type GenerateLoopRequest,
  type GenerationError,
  type GenerationPort,
  type GenerationResult,
  type SeparateStemsRequest,
  type Stem,
} from '../../domain/generation.ts'
import { failed, ok } from '../../domain/result.ts'
import { postForBytes, type ApiBody, type Fetch } from './http.ts'
import { readStemsZip } from './stemsZip.ts'

export type ElevenLabsGenerationOptions = {
  /** The user's key; undefined or blank until they enter one. */
  readonly apiKey: string | undefined
  readonly fetch: Fetch
}

export const createElevenLabsGeneration = ({ apiKey, fetch }: ElevenLabsGenerationOptions): GenerationPort => {
  const connection = connectionOf({ apiKey, fetch })
  return {
    composeSection: (request) => composeSection({ connection, request }),
    generateLoop: (request) => generateLoop({ connection, request }),
    separateStems: (request) => separateStems({ connection, request }),
  }
}

// --- the three operations -------------------------------------------------------

type Connection = GenerationResult<{ readonly apiKey: string; readonly fetch: Fetch }>

type OperationInput<R> = { readonly connection: Connection; readonly request: R }

const composeSection = async ({
  connection,
  request,
}: OperationInput<ComposeSectionRequest>): Promise<GenerationResult<AudioData>> => {
  if (connection.type === 'failed') return connection
  const checked = checkComposeSection(request)
  if (checked.type === 'failed') return checked
  const reply = await postForBytes({ ...connection.value, ...endpoints.music, body: musicBody(checked.value) })
  return mp3Of(reply)
}

const generateLoop = async ({
  connection,
  request,
}: OperationInput<GenerateLoopRequest>): Promise<GenerationResult<AudioData>> => {
  if (connection.type === 'failed') return connection
  const checked = checkGenerateLoop(request)
  if (checked.type === 'failed') return checked
  const reply = await postForBytes({ ...connection.value, ...endpoints.soundEffect, body: loopBody(checked.value) })
  return mp3Of(reply)
}

const separateStems = async ({
  connection,
  request,
}: OperationInput<SeparateStemsRequest>): Promise<GenerationResult<readonly Stem[]>> => {
  if (connection.type === 'failed') return connection
  const checked = checkSeparateStems(request)
  if (checked.type === 'failed') return checked
  const reply = await postForBytes({ ...connection.value, ...endpoints.stems, body: stemsBody(checked.value) })
  return stemsOf(reply)
}

// --- connection and endpoints ---------------------------------------------------

const connectionOf = ({ apiKey, fetch }: ElevenLabsGenerationOptions): Connection => {
  const key = apiKey?.trim() ?? ''
  return key === '' ? failed({ type: 'missing_key' }) : ok({ apiKey: key, fetch })
}

// 128 kbps MP3 at 44.1 kHz: allowed on every paid plan, Starter included.
const outputFormat = 'mp3_44100_128'
const musicModel = 'music_v2_5'
const soundEffectModel = 'eleven_text_to_sound_v2'

const endpoints = {
  music: { path: '/v1/music', query: { output_format: outputFormat } },
  soundEffect: { path: '/v1/sound-generation', query: { output_format: outputFormat } },
  stems: { path: '/v1/music/stem-separation', query: { output_format: outputFormat } },
} as const

// --- request bodies ---------------------------------------------------------------

const musicBody = ({ prompt, durationMs, instrumental }: ComposeSectionRequest): ApiBody => ({
  type: 'json',
  value: { prompt, music_length_ms: durationMs, model_id: musicModel, force_instrumental: instrumental },
})

const loopBody = ({ description, durationSeconds, promptInfluence }: GenerateLoopRequest): ApiBody => ({
  type: 'json',
  value: {
    text: description,
    loop: true,
    duration_seconds: durationSeconds,
    prompt_influence: promptInfluence,
    model_id: soundEffectModel,
  },
})

const stemsBody = ({ audio, variant }: SeparateStemsRequest): ApiBody => {
  const form = new FormData()
  form.append('file', audioBlob(audio), `audio.${audio.format}`)
  form.append('stem_variation_id', variant)
  return { type: 'form', value: form }
}

const mimeTypes = { mp3: 'audio/mpeg', wav: 'audio/wav' } as const

const audioBlob = ({ format, bytes }: AudioData): Blob =>
  // A copy: Blob wants bytes on a plain ArrayBuffer, not a shared one.
  new Blob([Uint8Array.from(bytes)], { type: mimeTypes[format] })

// --- reply bodies -------------------------------------------------------------------

const mp3Of = (reply: GenerationResult<Uint8Array>): GenerationResult<AudioData> =>
  reply.type === 'failed' ? reply : ok({ format: 'mp3', bytes: reply.value })

const stemsOf = (reply: GenerationResult<Uint8Array>): GenerationResult<readonly Stem[]> => {
  if (reply.type === 'failed') return reply
  const stems = readStemsZip(reply.value)
  return stems.type === 'ok' ? stems : failed(unreadableStems(stems.error.message))
}

const unreadableStems = (message: string): GenerationError => ({ type: 'unexpected_response', status: 200, message })
