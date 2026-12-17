// A generator that spends nothing: synthetic audio of the asked length, for
// tests, for developing the UI without a key, and for trying a render before
// entering one. A song "rendered" here is the uploaded mix itself, dipped
// where the plan asks for a transition: the joints are heard, nothing is
// generated. Any operation can be told to fail with a given error.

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
  type StemVariant,
  type UploadedSong,
  type UploadSongRequest,
} from '../../domain/generation.ts'
import type { GeneratorDescription } from '../../domain/generatorDescription.ts'
import { keysIn, keySpokenName } from '../../domain/key.ts'
import { failed, ok } from '../../domain/result.ts'
import type { RenderChunk } from '../../domain/songRender.ts'
import { decodeWav, encodeWav } from '../audio/wav.ts'

export type FakeFailures = { readonly [Operation in keyof GenerationPort]?: GenerationError }

export type FakeGenerationOptions = {
  readonly failures?: FakeFailures
  /** Pretend latency, to see the waiting states of the UI. */
  readonly delayMs?: number
}

export const createFakeGeneration = ({ failures = {}, delayMs = 0 }: FakeGenerationOptions = {}): GenerationPort => {
  // The mixes "uploaded" to this generator, by the id it gave them.
  const songs = new Map<SongId, AudioData>()
  const settle = async <T>(outcome: GenerationResult<T>): Promise<GenerationResult<T>> => {
    if (delayMs > 0) await sleep(delayMs)
    return outcome
  }
  return {
    composeSection: (request) =>
      settle(failureOr({ failure: failures.composeSection, outcome: () => fakeSection(request) })),
    generateLoop: (request) => settle(failureOr({ failure: failures.generateLoop, outcome: () => fakeLoop(request) })),
    separateStems: (request) =>
      settle(failureOr({ failure: failures.separateStems, outcome: () => fakeStems(request) })),
    uploadSong: (request) =>
      settle(failureOr({ failure: failures.uploadSong, outcome: () => fakeUpload({ request, songs }) })),
    renderSong: (request) =>
      settle(failureOr({ failure: failures.renderSong, outcome: () => fakeRender({ request, songs }) })),
  }
}

type FailureOrInput<T> = {
  readonly failure: GenerationError | undefined
  readonly outcome: () => GenerationResult<T>
}

const failureOr = <T>({ failure, outcome }: FailureOrInput<T>): GenerationResult<T> =>
  failure === undefined ? outcome() : failed(failure)

// --- fake outcomes ------------------------------------------------------------

const fakeSection = (request: ComposeSectionRequest): GenerationResult<ComposedSection> => {
  const checked = checkComposeSection(request)
  if (checked.type === 'failed') return checked
  return ok({ audio: sineWave({ seconds: request.durationMs / 1000, frequency: 220 }), description: fakeDescription(request) })
}

// Shaped as the real generator's: a short title, a line of description, broad genres, and a plan whose
// styles name the tempo and key the prompt asked for.
const fakeDescription = ({ prompt }: ComposeSectionRequest): GeneratorDescription => {
  const bpm = bpmIn(prompt)
  const [key] = keysIn(prompt)
  return {
    from: 'detailed',
    title: 'Fake Groove',
    description: `A steady instrumental groove, as asked: ${prompt.slice(0, 80)}`,
    genres: ['electronic', 'hip-hop'],
    styles: [
      ...(bpm === undefined ? [] : [`${String(bpm)} BPM`]),
      ...(key === undefined ? [] : [`${keySpokenName(key)} key`]),
      'steady loopable arrangement',
    ],
  }
}

const fakeLoop = (request: GenerateLoopRequest): GenerationResult<AudioData> => {
  const checked = checkGenerateLoop(request)
  if (checked.type === 'failed') return checked
  const bpm = bpmIn(request.description) ?? defaultBpm
  return ok(clickTrack({ seconds: request.durationSeconds, bpm }))
}

// Every fake stem is the whole input, so it decodes and plays like the real thing; but the vocals
// come back silent, as they do from the real separation of the instrumental music the fake makes.
const fakeStems = (request: SeparateStemsRequest): GenerationResult<readonly Stem[]> => {
  const checked = checkSeparateStems(request)
  if (checked.type === 'failed') return checked
  return ok(
    stemNames[request.variant].map((name) => ({ name, audio: name === 'vocals' ? silence() : copyOf(request.audio) })),
  )
}

const silence = (): AudioData => wavOf(new Float32Array(sampleRate))

type Songs = Map<SongId, AudioData>

const fakeUpload = ({ request, songs }: { readonly request: UploadSongRequest; readonly songs: Songs }): GenerationResult<UploadedSong> => {
  const checked = checkUploadSong(request)
  if (checked.type === 'failed') return checked
  const songId = `fake-song-${String(songs.size + 1)}`
  songs.set(songId, copyOf(request.audio))
  return ok({ songId })
}

const fakeRender = ({ request, songs }: { readonly request: RenderSongRequest; readonly songs: Songs }): GenerationResult<AudioData> => {
  const checked = checkRenderSong(request)
  if (checked.type === 'failed') return checked
  const mix = songs.get(request.songId)
  if (mix === undefined) return failed({ type: 'invalid_request', message: `No song ${request.songId} was uploaded.` })
  return ok(withFadedJoints({ mix, chunks: request.plan.chunks }))
}

type FadedJointsInput = { readonly mix: AudioData; readonly chunks: readonly RenderChunk[] }

// The mix, quieter towards the middle of every transition and back: a fade out of one section and into the next.
const withFadedJoints = ({ mix, chunks }: FadedJointsInput): AudioData => {
  const wav = decodeWav(mix.bytes)
  if (wav === undefined) return copyOf(mix)
  const { channels, sampleRate } = wav
  chunks.forEach((chunk) => {
    if (chunk.type !== 'transition') return
    const start = Math.round((chunk.startMs / 1000) * sampleRate)
    const length = Math.round(((chunk.endMs - chunk.startMs) / 1000) * sampleRate)
    channels.forEach((samples) => {
      dip({ samples: samples.subarray(start, start + length), length })
    })
  })
  return { format: 'wav', bytes: encodeWav({ channels, sampleRate }) }
}

// The level at the bottom of a faded joint: low enough to hear the joint, not a gap.
const dipFloor = 0.15

/** A raised cosine from full level down to the floor and back, over `length` samples; changed in place. */
const dip = ({ samples, length }: { readonly samples: Float32Array; readonly length: number }): void => {
  samples.forEach((sample, index) => {
    const depth = (1 - Math.cos((2 * Math.PI * index) / length)) / 2
    samples[index] = sample * (1 - (1 - dipFloor) * depth)
  })
}

const stemNames: Readonly<Record<StemVariant, readonly string[]>> = {
  two_stems_v1: ['vocals', 'instrumental'],
  six_stems_v1: ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'],
}

const defaultBpm = 120

/** The tempo written in a description such as "drum loop, 90 BPM, 4 bars". */
export const bpmIn = (description: string): number | undefined => {
  const match = /(\d+(?:\.\d+)?)\s*bpm/i.exec(description)
  return match?.[1] === undefined ? undefined : Number(match[1])
}

// --- synthetic audio ------------------------------------------------------------

const sampleRate = 22_050

type SineInput = { readonly seconds: number; readonly frequency: number }

const sineWave = ({ seconds, frequency }: SineInput): AudioData =>
  wavOf(samplesOf({ seconds, at: (time) => 0.3 * Math.sin(2 * Math.PI * frequency * time) }))

type ClickInput = { readonly seconds: number; readonly bpm: number }

// A short decaying 1 kHz blip on every beat.
const clickTrack = ({ seconds, bpm }: ClickInput): AudioData => {
  const beatSeconds = 60 / bpm
  const clickSeconds = 0.03
  return wavOf(
    samplesOf({
      seconds,
      at: (time) => {
        const sinceBeat = time % beatSeconds
        return sinceBeat < clickSeconds
          ? 0.6 * Math.sin(2 * Math.PI * 1000 * sinceBeat) * (1 - sinceBeat / clickSeconds)
          : 0
      },
    }),
  )
}

type SamplesInput = { readonly seconds: number; readonly at: (time: number) => number }

const samplesOf = ({ seconds, at }: SamplesInput): Float32Array =>
  Float32Array.from({ length: Math.round(seconds * sampleRate) }, (_, index) => at(index / sampleRate))

const wavOf = (samples: Float32Array): AudioData => ({ format: 'wav', bytes: encodeWav({ channels: [samples], sampleRate }) })

const copyOf = ({ format, bytes }: AudioData): AudioData => ({ format, bytes: bytes.slice() })

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
