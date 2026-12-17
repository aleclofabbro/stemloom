// The generation port: what the app asks of a music generator, in its own words.
// One adapter talks to ElevenLabs from the browser, a fake one serves tests and
// development; the UI sees only this port and its Result values.

import type { GeneratorDescription } from './generatorDescription.ts'
import { failed, ok, type Result } from './result.ts'
import type { SongRenderPlan } from './songRender.ts'

export type AudioFormat = 'mp3' | 'wav'

export type AudioData = { readonly format: AudioFormat; readonly bytes: Uint8Array }

export type ComposeSectionRequest = {
  /** The long prompt written from the guided brief, in English. */
  readonly prompt: string
  readonly durationMs: number
  readonly instrumental: boolean
}

/** A section and what the generator says of it; nothing said when its reply carried no readable description. */
export type ComposedSection = {
  readonly audio: AudioData
  readonly description: GeneratorDescription | undefined
}

export type GenerateLoopRequest = {
  readonly description: string
  readonly durationSeconds: number
  /** 0 to 1: how literally the generator follows the description. */
  readonly promptInfluence: number
}

export type StemVariant = 'two_stems_v1' | 'six_stems_v1'

export type SeparateStemsRequest = { readonly audio: AudioData; readonly variant: StemVariant }

export type Stem = { readonly name: string; readonly audio: AudioData }

/** What the generator calls a song it holds: an uploaded mix, to compose from. */
export type SongId = string

export type UploadSongRequest = { readonly audio: AudioData }

export type UploadedSong = { readonly songId: SongId }

export type RenderSongRequest = {
  /** The uploaded mix the plan keeps stretches of. */
  readonly songId: SongId
  readonly plan: SongRenderPlan
  /** A whole number: the same plan and seed lean towards the same music, without a promise. */
  readonly seed: number
}

/** Which limit a "too many requests" hit. The wait time is not readable from a browser. */
export type RequestLimit = 'requests' | 'concurrency' | 'system_busy'

export type GenerationError =
  | { readonly type: 'missing_key' }
  | { readonly type: 'invalid_key'; readonly message: string }
  | { readonly type: 'bad_prompt'; readonly message: string; readonly suggestion: string | undefined }
  | { readonly type: 'quota_exhausted'; readonly message: string }
  | { readonly type: 'rate_limited'; readonly limit: RequestLimit; readonly message: string }
  | { readonly type: 'not_available_on_plan'; readonly message: string }
  | { readonly type: 'invalid_request'; readonly message: string }
  | { readonly type: 'service_unavailable'; readonly status: number; readonly message: string }
  | { readonly type: 'network'; readonly message: string }
  | { readonly type: 'unexpected_response'; readonly status: number; readonly message: string }

export type GenerationResult<T> = Result<T, GenerationError>

export type GenerationPort = {
  readonly composeSection: (request: ComposeSectionRequest) => Promise<GenerationResult<ComposedSection>>
  readonly generateLoop: (request: GenerateLoopRequest) => Promise<GenerationResult<AudioData>>
  readonly separateStems: (request: SeparateStemsRequest) => Promise<GenerationResult<readonly Stem[]>>
  /** Hands a finished mix to the generator, billed like generating it. */
  readonly uploadSong: (request: UploadSongRequest) => Promise<GenerationResult<UploadedSong>>
  /** The uploaded mix played again by the model, with generated transitions where the plan asks. */
  readonly renderSong: (request: RenderSongRequest) => Promise<GenerationResult<AudioData>>
}

// Limits of the generators, checked before spending a paid call.
export const sectionDurationMs = { min: 3_000, max: 600_000 } as const
export const loopDurationSeconds = { min: 0.5, max: 30 } as const
export const promptInfluenceRange = { min: 0, max: 1 } as const

type Range = { readonly min: number; readonly max: number }

const isWithin = (value: number, range: Range): boolean =>
  Number.isFinite(value) && value >= range.min && value <= range.max

const invalidRequest = (message: string) => failed<GenerationError>({ type: 'invalid_request', message })

export const checkComposeSection = (
  request: ComposeSectionRequest,
): GenerationResult<ComposeSectionRequest> => {
  if (request.prompt.trim() === '') return invalidRequest('The prompt is empty.')
  if (!Number.isInteger(request.durationMs) || !isWithin(request.durationMs, sectionDurationMs))
    return invalidRequest(
      `A section lasts ${String(sectionDurationMs.min)}–${String(sectionDurationMs.max)} ms, in whole ms.`,
    )
  return ok(request)
}

export const checkGenerateLoop = (request: GenerateLoopRequest): GenerationResult<GenerateLoopRequest> => {
  if (request.description.trim() === '') return invalidRequest('The description is empty.')
  if (!isWithin(request.durationSeconds, loopDurationSeconds))
    return invalidRequest(
      `A loop lasts ${String(loopDurationSeconds.min)}–${String(loopDurationSeconds.max)} s.`,
    )
  if (!isWithin(request.promptInfluence, promptInfluenceRange))
    return invalidRequest('The prompt influence goes from 0 to 1.')
  return ok(request)
}

export const checkSeparateStems = (request: SeparateStemsRequest): GenerationResult<SeparateStemsRequest> =>
  request.audio.bytes.length === 0 ? invalidRequest('The audio to separate is empty.') : ok(request)

export const checkUploadSong = (request: UploadSongRequest): GenerationResult<UploadSongRequest> =>
  request.audio.bytes.length === 0 ? invalidRequest('The mix to upload is empty.') : ok(request)

export const checkRenderSong = (request: RenderSongRequest): GenerationResult<RenderSongRequest> => {
  if (request.songId.trim() === '') return invalidRequest('The uploaded song has no id.')
  if (request.plan.transitions === 0) return invalidRequest('The plan asks for no transition.')
  if (!Number.isInteger(request.seed) || request.seed < 0) return invalidRequest('The seed is a whole number, 0 or more.')
  return ok(request)
}
