// Three short real calls through the real adapter, to check the contracts and
// note the cost: a 10 s instrumental section, a 4-bar Sound Effects loop at
// 90 BPM, and the two stems of that section. Files go to tmp/ (git-ignored).
//
//   pnpm try-api        (= node --env-file-if-exists=.env scripts/try-api.ts)
//
// Spends credits. Reads ELEVENLABS_API_KEY from .env and never prints it: only
// response headers are logged, and the key travels in a request header.

import { mkdir, writeFile } from 'node:fs/promises'
import { createElevenLabsGeneration } from '../src/adapters/api/elevenLabsGeneration.ts'
import type { Fetch } from '../src/adapters/api/http.ts'
import { barsToSeconds } from '../src/domain/bars.ts'
import type { AudioData, GenerationResult } from '../src/domain/generation.ts'
import { ok } from '../src/domain/result.ts'

const outputDir = new URL('../tmp/', import.meta.url)
// The adapter asks for mp3_44100_128: duration from size is close for CBR MP3.
const mp3BitsPerSecond = 128_000

const main = async (): Promise<number> => {
  const apiKey = process.env['ELEVENLABS_API_KEY']?.trim() ?? ''
  if (apiKey === '') {
    console.error('ELEVENLABS_API_KEY is missing: copy .env.example to .env, add the key, run `pnpm try-api` again.')
    return 1
  }
  await mkdir(outputDir, { recursive: true })
  const generation = createElevenLabsGeneration({ apiKey, fetch: loggingFetch })

  const section = await generation.composeSection({
    prompt:
      'Warm instrumental lo-fi hip hop groove at 90 BPM in A minor: dusty swung drums, round electric bass, ' +
      'mellow Rhodes chords, soft vinyl crackle. Steady and loopable, no intro, no fade.',
    durationMs: 10_000,
    instrumental: true,
  })
  const sectionAudio = section.type === 'ok' ? ok(section.value.audio) : section
  await report({ step: 'section (music_v2_5, 10 s, detailed)', result: sectionAudio, file: 'section' })
  if (section.type === 'ok') console.log('described as', section.value.description)

  const loopSeconds = Math.round(barsToSeconds({ bars: 4, tempo: { bpm: 90 } }) * 100) / 100
  const loop = await generation.generateLoop({
    description: 'Tight boom-bap drum loop, 90 BPM, 4 bars of 4/4: kick, snare, closed hi-hats. Dry, no melody.',
    durationSeconds: loopSeconds,
    promptInfluence: 0.6,
  })
  await report({ step: `loop (Sound Effects, ${String(loopSeconds)} s)`, result: loop, file: 'loop' })

  if (section.type === 'failed') {
    console.log('\n## stems: skipped, no section to separate')
    return 1
  }
  const stems = await generation.separateStems({ audio: section.value.audio, variant: 'two_stems_v1' })
  console.log('\n## stems (two_stems_v1)')
  if (stems.type === 'failed') {
    console.log('FAILED', stems.error)
    return 1
  }
  await Promise.all(stems.value.map(({ name, audio }) => saveAudio({ file: `stems-${name}`, audio })))
  return loop.type === 'ok' ? 0 : 1
}

type ReportInput = { readonly step: string; readonly result: GenerationResult<AudioData>; readonly file: string }

const report = async ({ step, result, file }: ReportInput): Promise<void> => {
  console.log(`\n## ${step}`)
  if (result.type === 'failed') console.log('FAILED', result.error)
  else await saveAudio({ file, audio: result.value })
}

type SaveInput = { readonly file: string; readonly audio: AudioData }

const saveAudio = async ({ file, audio }: SaveInput): Promise<void> => {
  const path = new URL(`${file}.${audio.format}`, outputDir)
  await writeFile(path, audio.bytes)
  const seconds = audio.format === 'mp3' ? ((audio.bytes.length * 8) / mp3BitsPerSecond).toFixed(2) : '?'
  console.log(`saved ${path.pathname}: ${String(audio.bytes.length)} bytes, ~${seconds} s`)
}

// Logs every reply's status and headers (cost, song-id, request id…). The
// browser cannot read most of them: the API exposes none through CORS.
const loggingFetch: Fetch = async (input, init) => {
  const started = Date.now()
  const response = await fetch(input, init)
  const url = typeof input === 'string' ? new URL(input) : input instanceof URL ? input : new URL(input.url)
  console.log(`\n${String(response.status)} ${url.pathname}${url.search} in ${String(Date.now() - started)} ms`)
  response.headers.forEach((value, name) => {
    if (name !== 'set-cookie') console.log(`  ${name}: ${value}`)
  })
  return response
}

process.exitCode = await main()
