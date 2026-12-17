// The generation port on the ElevenLabs API, called straight from the browser
// with the user's own key (CORS is open on these endpoints). The key comes in
// as a parameter: this module reads no global state.
//
// Contracts checked on the API reference, 13 Dec 2026:
//   POST /v1/music/detailed         JSON {prompt, music_length_ms, model_id, force_instrumental}
//                                   -> multipart/mixed: a JSON part {composition_plan, song_metadata}, an audio/mpeg part
//   POST /v1/sound-generation       JSON {text, loop, duration_seconds, prompt_influence, model_id}
//   POST /v1/music/stem-separation  multipart {file, stem_variation_id} -> zip
//   POST /v1/music/upload           multipart {file} -> JSON {song_id, ...}
//   POST /v1/music                  JSON {composition_plan: {chunks}, model_id, seed}
// A plan's chunk either keeps a stretch of an uploaded song, {song_id, range},
// or is generated: {text, duration_ms, positive_styles, negative_styles,
// context_adherence}. The song id is in the upload's JSON body, so a browser
// reads it (the `song-id` header of a generation is not exposed through CORS).
// A section's song_metadata has title, description and genres; the chunks of its
// plan have positive_styles, where tempo and key are named as words ("90 BPM",
// "A minor key"), when they are. Readable from a browser (CORS open, the
// Content-Type with its boundary readable): tried 17 Dec 2026, 10 s in 2 s.
// All but the upload take ?output_format=. It is always explicit: for v2 music models
// "auto" means mp3_48000_192, and 192 kbps needs the Creator plan or above.

import {
  checkComposeSection,
  checkGenerateLoop,
  checkRenderSong,
  checkSeparateStems,
  checkUploadSong,
  type AudioData,
  type ComposedSection,
  type ComposeSectionRequest,
  type GenerateLoopRequest,
  type GenerationError,
  type GenerationPort,
  type GenerationResult,
  type RenderSongRequest,
  type SeparateStemsRequest,
  type SongId,
  type Stem,
  type UploadedSong,
  type UploadSongRequest,
} from '../../domain/generation.ts'
import type { GeneratorDescription } from '../../domain/generatorDescription.ts'
import { failed, ok } from '../../domain/result.ts'
import type { RenderChunk } from '../../domain/songRender.ts'
import { isArray, isPlainObject, isString, tryit } from 'radashi'
import { postForBytes, postForJson, postForParts, type ApiBody, type Fetch } from './http.ts'
import type { Part } from './multipart.ts'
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
    uploadSong: (request) => uploadSong({ connection, request }),
    renderSong: (request) => renderSong({ connection, request }),
  }
}

// --- the operations -----------------------------------------------------------

type Connection = GenerationResult<{ readonly apiKey: string; readonly fetch: Fetch }>

type OperationInput<R> = { readonly connection: Connection; readonly request: R }

const composeSection = async ({
  connection,
  request,
}: OperationInput<ComposeSectionRequest>): Promise<GenerationResult<ComposedSection>> => {
  if (connection.type === 'failed') return connection
  const checked = checkComposeSection(request)
  if (checked.type === 'failed') return checked
  const reply = await postForParts({ ...connection.value, ...endpoints.musicDetailed, body: musicBody(checked.value) })
  return composedSectionOf(reply)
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

const uploadSong = async ({
  connection,
  request,
}: OperationInput<UploadSongRequest>): Promise<GenerationResult<UploadedSong>> => {
  if (connection.type === 'failed') return connection
  const checked = checkUploadSong(request)
  if (checked.type === 'failed') return checked
  const reply = await postForJson({ ...connection.value, ...endpoints.upload, body: uploadBody(checked.value) })
  return uploadedSongOf(reply)
}

const renderSong = async ({
  connection,
  request,
}: OperationInput<RenderSongRequest>): Promise<GenerationResult<AudioData>> => {
  if (connection.type === 'failed') return connection
  const checked = checkRenderSong(request)
  if (checked.type === 'failed') return checked
  const reply = await postForBytes({ ...connection.value, ...endpoints.music, body: renderBody(checked.value) })
  return mp3Of(reply)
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
  musicDetailed: { path: '/v1/music/detailed', query: { output_format: outputFormat } },
  soundEffect: { path: '/v1/sound-generation', query: { output_format: outputFormat } },
  stems: { path: '/v1/music/stem-separation', query: { output_format: outputFormat } },
  upload: { path: '/v1/music/upload', query: {} },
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

const uploadBody = ({ audio }: UploadSongRequest): ApiBody => {
  const form = new FormData()
  form.append('file', audioBlob(audio), `stemloom-mix.${audio.format}`)
  return { type: 'form', value: form }
}

const renderBody = ({ songId, plan, seed }: RenderSongRequest): ApiBody => ({
  type: 'json',
  value: {
    composition_plan: { chunks: plan.chunks.map((chunk) => planChunk({ chunk, songId })) },
    model_id: musicModel,
    seed,
  },
})

type PlanChunkInput = { readonly chunk: RenderChunk; readonly songId: SongId }

// A transition has no conditioning_ref: with one, the model copies the cut it is asked to bridge (probed 13 Dec 2026).
const planChunk = ({ chunk, songId }: PlanChunkInput): Readonly<Record<string, unknown>> =>
  chunk.type === 'kept'
    ? { song_id: songId, range: { start_ms: chunk.startMs, end_ms: chunk.endMs } }
    : {
        text: chunk.text,
        duration_ms: chunk.endMs - chunk.startMs,
        positive_styles: chunk.styles,
        negative_styles: chunk.avoid,
        context_adherence: 'high',
      }

const mimeTypes = { mp3: 'audio/mpeg', wav: 'audio/wav' } as const

const audioBlob = ({ format, bytes }: AudioData): Blob =>
  // A copy: Blob wants bytes on a plain ArrayBuffer, not a shared one.
  new Blob([Uint8Array.from(bytes)], { type: mimeTypes[format] })

// --- reply bodies -------------------------------------------------------------------

const mp3Of = (reply: GenerationResult<Uint8Array>): GenerationResult<AudioData> =>
  reply.type === 'failed' ? reply : ok({ format: 'mp3', bytes: reply.value })

const uploadedSongOf = (reply: GenerationResult<unknown>): GenerationResult<UploadedSong> => {
  if (reply.type === 'failed') return reply
  const songId = isPlainObject(reply.value) ? (reply.value as Record<string, unknown>)['song_id'] : undefined
  return isString(songId) && songId !== ''
    ? ok({ songId })
    : failed({ type: 'unexpected_response', status: 200, message: 'The upload gave back no song id.' })
}

// The audio part is the section; the JSON part, what the generator says of it. A
// JSON part missing or unreadable costs only the description: the audio is paid for.
const composedSectionOf = (reply: GenerationResult<readonly Part[]>): GenerationResult<ComposedSection> => {
  if (reply.type === 'failed') return reply
  const audio = reply.value.find((part) => typeOfPart(part).startsWith('audio/'))
  if (audio === undefined || audio.body.length === 0)
    return failed({ type: 'unexpected_response', status: 200, message: 'The reply carries no audio.' })
  const json = reply.value.find((part) => typeOfPart(part).includes('json'))
  return ok({ audio: { format: 'mp3', bytes: audio.body }, description: json === undefined ? undefined : descriptionOf(json.body) })
}

const typeOfPart = ({ headers }: Part): string => (headers['content-type'] ?? '').toLowerCase()

/** What the JSON part of a detailed reply says of the section; undefined if it says nothing readable. */
export const descriptionOf = (body: Uint8Array): GeneratorDescription | undefined => {
  const [, json] = tryit(JSON.parse)(new TextDecoder().decode(body)) as [unknown, unknown]
  const metadata = fieldOf(json, 'song_metadata')
  if (!isPlainObject(metadata)) return undefined
  const chunks = fieldOf(fieldOf(json, 'composition_plan'), 'chunks')
  return {
    from: 'detailed',
    title: stringOf(fieldOf(metadata, 'title')),
    description: stringOf(fieldOf(metadata, 'description')),
    genres: stringsOf(fieldOf(metadata, 'genres')),
    styles: isArray(chunks) ? chunks.flatMap((chunk) => stringsOf(fieldOf(chunk, 'positive_styles'))) : [],
  }
}

const fieldOf = (value: unknown, name: string): unknown =>
  isPlainObject(value) ? (value as Readonly<Record<string, unknown>>)[name] : undefined

const stringOf = (value: unknown): string => (isString(value) ? value.trim() : '')

const stringsOf = (value: unknown): readonly string[] =>
  isArray(value) ? value.flatMap((each) => (isString(each) && each.trim() !== '' ? [each.trim()] : [])) : []

const stemsOf = (reply: GenerationResult<Uint8Array>): GenerationResult<readonly Stem[]> => {
  if (reply.type === 'failed') return reply
  const stems = readStemsZip(reply.value)
  return stems.type === 'ok' ? stems : failed(unreadableStems(stems.error.message))
}

const unreadableStems = (message: string): GenerationError => ({ type: 'unexpected_response', status: 200, message })
