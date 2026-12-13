// A generator that spends nothing: synthetic audio of the asked length, for
// tests and for developing the UI without a key. Any operation can be told to
// fail with a given error.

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
  type StemVariant,
} from '../../domain/generation.ts'
import { failed, ok } from '../../domain/result.ts'
import { encodeWav } from '../audio/wav.ts'

export type FakeFailures = { readonly [Operation in keyof GenerationPort]?: GenerationError }

export type FakeGenerationOptions = {
  readonly failures?: FakeFailures
  /** Pretend latency, to see the waiting states of the UI. */
  readonly delayMs?: number
}

export const createFakeGeneration = ({ failures = {}, delayMs = 0 }: FakeGenerationOptions = {}): GenerationPort => {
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
  }
}

type FailureOrInput<T> = {
  readonly failure: GenerationError | undefined
  readonly outcome: () => GenerationResult<T>
}

const failureOr = <T>({ failure, outcome }: FailureOrInput<T>): GenerationResult<T> =>
  failure === undefined ? outcome() : failed(failure)

// --- fake outcomes ------------------------------------------------------------

const fakeSection = (request: ComposeSectionRequest): GenerationResult<AudioData> => {
  const checked = checkComposeSection(request)
  return checked.type === 'failed' ? checked : ok(sineWave({ seconds: request.durationMs / 1000, frequency: 220 }))
}

const fakeLoop = (request: GenerateLoopRequest): GenerationResult<AudioData> => {
  const checked = checkGenerateLoop(request)
  if (checked.type === 'failed') return checked
  const bpm = bpmIn(request.description) ?? defaultBpm
  return ok(clickTrack({ seconds: request.durationSeconds, bpm }))
}

// Every fake stem is the whole input: it decodes and plays like the real thing.
const fakeStems = (request: SeparateStemsRequest): GenerationResult<readonly Stem[]> => {
  const checked = checkSeparateStems(request)
  if (checked.type === 'failed') return checked
  return ok(stemNames[request.variant].map((name) => ({ name, audio: copyOf(request.audio) })))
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
