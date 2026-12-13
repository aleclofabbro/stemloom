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
import type { Stretch, StretchInput } from './gridRenderer.ts'
import { samplesOf } from './samples.ts'

SignalsmithStretch.moduleUrl = workletUrl

// The node needs its latency (0.12 s) of run-up before the first sample comes
// out right: the render starts this early, and the run-up is thrown away.
const runUpSeconds = 0.25

const stretchOnce = async ({ channels, sampleRate, rate, semitones, length }: StretchInput) => {
  const runUp = samplesOf({ seconds: runUpSeconds, sampleRate })
  const context = new OfflineAudioContext(channels.length, runUp + length, sampleRate)
  const node = await SignalsmithStretch(context, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [channels.length],
  })
  await node.addBuffers(channels)
  // The input's first sample comes out exactly at the end of the run-up.
  await node.schedule({ active: true, input: 0, output: runUpSeconds, rate, semitones })
  node.connect(context.destination)
  const rendered = await context.startRendering()
  return channelsOf(rendered).map((samples) => samples.subarray(runUp))
}

// Each stretch has its own offline context, with its own thread and
// WebAssembly instance: a song asks for dozens at once, a few run at a time.
const maxAtOnce = 4

export const stretchWithSignalsmith: Stretch = limitConcurrency({ run: stretchOnce, limit: maxAtOnce })
