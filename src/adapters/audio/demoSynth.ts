// The demo loops as sound: every hit and note of a score becomes samples, laid
// on the loop where the score says. Small on purpose (sine waves, a little
// frequency modulation, noise from a seed), and the same samples every time.
// A long note lets go in time to fall silent by the end of the loop, so that
// the first pass starts clean; what a drum or a short note rings past the end
// wraps to the start, so it repeats without a gap.

import { stepsPerBar, type DemoDrum, type DemoLoop, type DemoSound, type DemoTimbre } from '../../domain/demoPack.ts'
import type { AudioData } from '../../domain/generation.ts'
import { seededRandom } from '../../domain/random.ts'
import { peakOf } from './samples.ts'
import { encodeWav } from './wav.ts'

/**
 * The rate the grid plays at: a loop made at another rate would be resampled
 * on decoding, and the resampler bends its edges, so that its end no longer
 * meets its start.
 */
export const demoSampleRate = 44_100

export const synthesizeDemoLoop = (loop: DemoLoop): AudioData => ({
  format: 'wav',
  bytes: encodeWav({ channels: [demoLoopSamples(loop)], sampleRate: demoSampleRate }),
})

/** One pass of the loop, mono, at its declared tempo and loudness. */
export const demoLoopSamples = (loop: DemoLoop): Float32Array => {
  const mix = new Float32Array(Math.round(loopSecondsOf(loop) * demoSampleRate))
  loop.sounds.forEach((sound, index) => {
    addWrapped({ mix, start: startSampleOf({ loop, sound }), samples: samplesOfSound({ loop, sound, seed: index + 1 }) })
  })
  return scaledToPeak({ samples: mix, peak: loop.peak })
}

// --- one sound of the score -----------------------------------------------------------------------

const stepSecondsOf = ({ bpm }: DemoLoop): number => 60 / bpm / 4

type SoundInput = { readonly loop: DemoLoop; readonly sound: DemoSound }

/** Every second sixteenth comes late by the swing. */
const startSampleOf = ({ loop, sound }: SoundInput): number => {
  const swung = sound.step % 2 === 1 ? loop.swing : 0
  return Math.round((sound.step + swung) * stepSecondsOf(loop) * demoSampleRate)
}

const samplesOfSound = ({ loop, sound, seed }: SoundInput & { readonly seed: number }): Float32Array => {
  const voice =
    sound.type === 'drum'
      ? drumVoices[sound.drum]
      : toneVoice({ timbre: sound.timbre, hertz: hertzOf(sound.midi), heldSeconds: heldSecondsOf({ loop, sound }) })
  return renderVoice({ voice, level: sound.level, seed })
}

type ToneInput = { readonly loop: DemoLoop; readonly sound: Extract<DemoSound, { readonly type: 'tone' }> }

// As written; a note with a long release is let go early enough for it to
// end with the loop. A short release may wrap, like a drum: an offbeat bass
// line needs that little to sound from the first sample.
const heldSecondsOf = ({ loop, sound }: ToneInput): number => {
  const held = sound.steps * stepSecondsOf(loop)
  const { release } = timbres[sound.timbre]
  if (release <= wrappingRelease) return held
  const left = loopSecondsOf(loop) - startSampleOf({ loop, sound }) / demoSampleRate
  return Math.max(0, Math.min(held, left - release))
}

const wrappingRelease = 0.1

const loopSecondsOf = (loop: DemoLoop): number => loop.bars * stepsPerBar * stepSecondsOf(loop)

const hertzOf = (midi: number): number => 440 * 2 ** ((midi - 69) / 12)

// --- voices ----------------------------------------------------------------------------------------

/** What a voice is given at each sample: the time since it started, and two kinds of noise. */
type Moment = {
  readonly time: number
  /** White noise, from −1 to 1. */
  readonly noise: number
  /** The same noise with its lows taken out: a hiss. */
  readonly hiss: number
}

type Voice = { readonly seconds: number; readonly at: (moment: Moment) => number }

const turn = 2 * Math.PI

const sine = (hertz: number, time: number): number => Math.sin(turn * hertz * time)

/** Fades away with this time constant. */
const decay = (time: number, seconds: number): number => Math.exp(-time / seconds)

const drumVoices: Readonly<Record<DemoDrum, Voice>> = {
  // A sine that falls from a knock to a thud.
  kick: {
    seconds: 0.45,
    at: ({ time }) => Math.sin(turn * (46 * time + 2.6 * (1 - decay(time, 0.035)))) * decay(time, 0.15),
  },
  snare: {
    seconds: 0.3,
    at: ({ time, noise }) => 0.75 * noise * decay(time, 0.07) + 0.5 * sine(185, time) * decay(time, 0.05),
  },
  hat: { seconds: 0.12, at: ({ time, hiss }) => hiss * decay(time, 0.022) },
  // Three quick bursts, then the room.
  clap: {
    seconds: 0.3,
    at: ({ time, hiss, noise }) => (0.6 * hiss + 0.4 * noise) * (decay(time % 0.011, 0.004) * (time < 0.033 ? 1 : 0) + decay(time, 0.08) * 0.6),
  },
  rim: {
    seconds: 0.1,
    at: ({ time }) => 0.7 * sine(1720, time) * decay(time, 0.012) + 0.5 * sine(470, time) * decay(time, 0.02),
  },
}

type ToneVoiceInput = { readonly timbre: DemoTimbre; readonly hertz: number; readonly heldSeconds: number }

const toneVoice = ({ timbre, hertz, heldSeconds }: ToneVoiceInput): Voice => {
  const { attack, release, wave } = timbres[timbre]
  return {
    seconds: heldSeconds + release,
    at: ({ time }) => wave({ hertz, time }) * heldEnvelope({ time, heldSeconds, attack, release }),
  }
}

type Timbre = {
  /** Seconds to rise, and to fall once the note is let go. */
  readonly attack: number
  readonly release: number
  readonly wave: (input: { readonly hertz: number; readonly time: number }) => number
}

/** A sine whose phase is pushed by another sine: brighter the larger the index. */
type FmInput = { readonly hertz: number; readonly time: number; readonly ratio: number; readonly index: number }

const fm = ({ hertz, time, ratio, index }: FmInput): number =>
  Math.sin(turn * hertz * time + index * sine(hertz * ratio, time))

const timbres: Readonly<Record<DemoTimbre, Timbre>> = {
  bass: {
    attack: 0.008,
    release: 0.06,
    wave: ({ hertz, time }) => (sine(hertz, time) + 0.3 * sine(hertz * 2, time) + 0.08 * sine(hertz * 3, time)) * (0.6 + 0.4 * decay(time, 0.5)),
  },
  // An electric piano: bright at the hammer, round after, with a slow tremolo.
  keys: {
    attack: 0.004,
    release: 0.25,
    wave: ({ hertz, time }) =>
      fm({ hertz, time, ratio: 1, index: 1.6 * decay(time, 0.3) + 0.2 }) * decay(time, 1.4) * (1 + 0.12 * sine(4.5, time)),
  },
  pluck: {
    attack: 0.002,
    release: 0.3,
    wave: ({ hertz, time }) => fm({ hertz, time, ratio: 2, index: 2.2 * decay(time, 0.07) }) * decay(time, 0.28),
  },
  // Two voices a hair apart, and one an octave up.
  pad: {
    attack: 0.4,
    release: 0.6,
    wave: ({ hertz, time }) => 0.45 * sine(hertz * 0.997, time) + 0.45 * sine(hertz * 1.003, time) + 0.15 * sine(hertz * 2.001, time),
  },
  // The first harmonics of a sawtooth, short.
  stab: {
    attack: 0.003,
    release: 0.05,
    wave: ({ hertz, time }) =>
      [1, 2, 3, 4, 5, 6].reduce((sum, harmonic) => sum + sine(hertz * harmonic, time) / harmonic, 0) * decay(time, 0.14),
  },
}

type HeldEnvelopeInput = {
  readonly time: number
  readonly heldSeconds: number
  readonly attack: number
  readonly release: number
}

/** From 0 up to 1 over the attack, 1 while the note is held, back to 0 over the release. */
const heldEnvelope = ({ time, heldSeconds, attack, release }: HeldEnvelopeInput): number => {
  const rise = Math.min(1, time / attack)
  const fall = time < heldSeconds ? 1 : Math.max(0, 1 - (time - heldSeconds) / release)
  return rise * fall
}

// --- samples ------------------------------------------------------------------------------------------

type RenderVoiceInput = { readonly voice: Voice; readonly level: number; readonly seed: number }

const renderVoice = ({ voice, level, seed }: RenderVoiceInput): Float32Array => {
  const random = seededRandom(seed)
  let previousNoise = 0
  return Float32Array.from({ length: Math.round(voice.seconds * demoSampleRate) }, (_, index) => {
    const noise = random() * 2 - 1
    const hiss = (noise - previousNoise) / 2
    previousNoise = noise
    return level * voice.at({ time: index / demoSampleRate, noise, hiss })
  })
}

type AddWrappedInput = { readonly mix: Float32Array; readonly start: number; readonly samples: Float32Array }

/** Adds the samples to the mix from the start; past the end, they go on from the beginning. */
const addWrapped = ({ mix, start, samples }: AddWrappedInput): void => {
  samples.forEach((sample, index) => {
    const at = (start + index) % mix.length
    mix[at] = (mix[at] ?? 0) + sample
  })
}

type ScaledToPeakInput = { readonly samples: Float32Array; readonly peak: number }

const scaledToPeak = ({ samples, peak }: ScaledToPeakInput): Float32Array => {
  const loudest = peakOf([samples])
  return loudest === 0 ? samples : samples.map((sample) => (sample * peak) / loudest)
}
