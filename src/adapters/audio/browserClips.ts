// Decoding audio in the browser with Web Audio, once per audio id: the library
// measures new audio with it, draws waveforms from it, and the preview and the
// grid renderer play its buffers. Decoded clips stay in memory for the session.

import { tryit } from 'radashi'
import type { AudioMeasure } from '../../app/ports.ts'
import type { AudioId } from '../../domain/fragment.ts'
import type { AudioData } from '../../domain/generation.ts'
import type { StoredAudio } from '../storage/projectContents.ts'
import { audibleSpanOf, waveformPeaks, type AudibleSpan, type Channels, type Peak } from './clip.ts'

export type DecodedClip = {
  readonly buffer: AudioBuffer
  /** Without the silence at the edges: what a loop repeats. */
  readonly audible: AudibleSpan
  /** A fixed number of slices, whatever the length: grid cells draw the same peaks. */
  readonly peaks: readonly Peak[]
}

export type ClipOutcome =
  | { readonly type: 'decoded'; readonly clip: DecodedClip }
  | { readonly type: 'undecodable'; readonly message: string }
  | { readonly type: 'missing' }

export type BrowserClips = {
  /** The clip of audio already in the store. */
  readonly clipOf: (id: AudioId) => Promise<ClipOutcome>
  /** Decodes new audio, keeping the clip for when it is shown. */
  readonly measureAudio: (stored: StoredAudio) => Promise<AudioMeasure>
  /** After the project is replaced: the same ids may now name other audio. */
  readonly forgetAll: () => void
}

export type CreateBrowserClipsInput = { readonly readAudio: (id: AudioId) => Promise<AudioData | undefined> }

export const peakCount = 160

export const createBrowserClips = ({ readAudio }: CreateBrowserClipsInput): BrowserClips => {
  const clips = new Map<AudioId, Promise<ClipOutcome>>()
  const cached = (id: AudioId, load: () => Promise<ClipOutcome>): Promise<ClipOutcome> => {
    const known = clips.get(id)
    if (known !== undefined) return known
    const loading = load()
    clips.set(id, loading)
    return loading
  }
  return {
    clipOf: (id) =>
      cached(id, async () => {
        const audio = await readAudio(id)
        return audio === undefined ? { type: 'missing' } : decodeClip(audio)
      }),
    measureAudio: async ({ id, audio }) => measureOf(await cached(id, () => decodeClip(audio))),
    forgetAll: () => {
      clips.clear()
    },
  }
}

// --- one level down ----------------------------------------------------------------------

/**
 * Every clip is decoded to this rate, and the grid is rendered and played at
 * it: no resampling between the library and the mix.
 */
export const clipSampleRate = 44_100

const decodeClip = async ({ bytes }: AudioData): Promise<ClipOutcome> => {
  // An offline context decodes without needing a user gesture, unlike a live one.
  const context = new OfflineAudioContext(1, 1, clipSampleRate)
  // decodeAudioData takes the buffer over: it gets a copy.
  const [error, buffer] = await tryit(() => context.decodeAudioData(Uint8Array.from(bytes).buffer))()
  if (error !== undefined) return { type: 'undecodable', message: error.message }
  const channels = channelsOf(buffer)
  return {
    type: 'decoded',
    clip: {
      buffer,
      audible: audibleSpanOf({ channels, sampleRate: buffer.sampleRate }),
      peaks: waveformPeaks({ channels, count: peakCount }),
    },
  }
}

export const channelsOf = (buffer: AudioBuffer): Channels =>
  Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index))

const measureOf = (outcome: ClipOutcome): AudioMeasure => {
  switch (outcome.type) {
    case 'decoded':
      return outcome.clip.audible.seconds > 0
        ? { type: 'audible', seconds: outcome.clip.audible.seconds }
        : { type: 'silent' }
    case 'undecodable':
      return outcome
    case 'missing':
      return { type: 'undecodable', message: 'The audio is missing.' }
  }
}
