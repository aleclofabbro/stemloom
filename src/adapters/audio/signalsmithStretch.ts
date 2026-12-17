// Time-stretch and pitch-shift with Signalsmith Stretch (MIT), an AudioWorklet
// running WebAssembly. Rendered offline, faster than real time: the grid
// renderer asks for one pass of a loop at a new tempo and key, and gets
// samples back.

import SignalsmithStretch from 'signalsmith-stretch'
// The library's own file, emitted as an asset: the worklet loads it from this
// origin. Left to itself the library builds the module from a blob: URL, which
// the page's Content Security Policy (script-src 'self') refuses.
import workletUrl from 'signalsmith-stretch?url'
import { channelsOf } from './browserClips.ts'
import { limitConcurrency } from './concurrency.ts'
import type { PassSurroundings, Stretch, StretchInput } from './gridRenderer.ts'
import { circularExcerpt, samplesOf } from './samples.ts'

SignalsmithStretch.moduleUrl = workletUrl

// The node needs its latency (0.12 s) of run-up before the first sample comes
// out right: the render starts this early, and the run-up is thrown away.
const runUpSeconds = 0.25

// Then it is given some of what surrounds the pass, before and after it: its
// edges are processed like its middle, not faded in from silence. Thrown away too.
const surroundSeconds = 0.15

const stretchOnce = async ({ channels, surroundings, sampleRate, rate, semitones, formants, length }: StretchInput) => {
  // Output samples before the pass, and the input they take.
  const before = samplesOf({ seconds: surroundSeconds, sampleRate })
  const inputBefore = before * rate
  const padding = Math.ceil(inputBefore)
  const inputAfter = Math.ceil((surroundSeconds + runUpSeconds) * sampleRate * rate)
  const input = channels.map((pass) =>
    surroundedPass({ pass, surroundings, before: padding, after: inputAfter }),
  )
  const runUp = samplesOf({ seconds: runUpSeconds, sampleRate })
  const context = new OfflineAudioContext(channels.length, runUp + before + length, sampleRate)
  const node = await SignalsmithStretch(context, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [channels.length],
  })
  await node.addBuffers(input)
  // Read from a little into the padding, so that the pass's first sample comes out exactly `before` samples after the run-up.
  await node.schedule({
    active: true,
    input: (padding - inputBefore) / sampleRate,
    output: runUp / sampleRate,
    rate,
    semitones,
    formantCompensation: formants,
  })
  node.connect(context.destination)
  const rendered = await context.startRendering()
  return channelsOf(rendered).map((samples) => samples.subarray(runUp + before))
}

type SurroundedPassInput = {
  readonly pass: Float32Array
  readonly surroundings: PassSurroundings
  readonly before: number
  readonly after: number
}

// The pass with what plays around it: the loop's own end and start when it repeats, else silence.
const surroundedPass = ({ pass, surroundings, before, after }: SurroundedPassInput): Float32Array => {
  const surrounded = new Float32Array(before + pass.length + after)
  surrounded.set(pass, before)
  if (surroundings === 'silence' || pass.length === 0) return surrounded
  surrounded.set(circularExcerpt({ samples: pass, start: -before, length: before }), 0)
  surrounded.set(circularExcerpt({ samples: pass, start: pass.length, length: after }), before + pass.length)
  return surrounded
}

// Each stretch has its own offline context, with its own thread and
// WebAssembly instance: a song asks for dozens at once, a few run at a time.
const maxAtOnce = 4

export const stretchWithSignalsmith: Stretch = limitConcurrency({ run: stretchOnce, limit: maxAtOnce })
