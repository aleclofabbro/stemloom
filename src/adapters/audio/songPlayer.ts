// Playing a rendered grid: every track of every section is a buffer started
// at its exact time on the audio clock, so tracks stay together and sections
// follow each other without a gap. Each track goes through its own gain, which
// mute and solo open and close while it plays, then through a master gain set
// so that all the tracks together do not clip. The audio context is created on
// the first play, from the user's click, as browsers require.

import type { TrackId } from '../../domain/grid.ts'
import type { Channels } from './clip.ts'
import { mixdownOf, type RenderedGrid } from './gridRenderer.ts'
import { clippingGain } from './samples.ts'

export type PlayGridInput = {
  readonly grid: RenderedGrid
  readonly audibleTrackIds: readonly TrackId[]
  /** Called when the last section ends by itself, not on stop. */
  readonly onEnded: () => void
}

export type SongPlayer = {
  readonly play: (input: PlayGridInput) => void
  /** Mute and solo, also while playing. */
  readonly setAudibleTracks: (trackIds: readonly TrackId[]) => void
  readonly stop: () => void
  /** Seconds played so far; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

type Playing = {
  readonly startTime: number
  readonly sources: readonly AudioScheduledSourceNode[]
  readonly gains: ReadonlyMap<TrackId, GainNode>
  readonly master: GainNode
}

// Scheduling a little ahead leaves the audio thread time to pick the buffers up.
const leadSeconds = 0.06
// Short enough to feel instant, long enough not to click.
const gainSmoothingSeconds = 0.01

export const createSongPlayer = (): SongPlayer => {
  let context: AudioContext | undefined
  let playing: Playing | undefined
  const stop = () => {
    if (playing === undefined) return
    playing.sources.forEach((source) => {
      source.onended = null
      source.stop()
      source.disconnect()
    })
    playing.gains.forEach((gain) => {
      gain.disconnect()
    })
    playing.master.disconnect()
    playing = undefined
  }
  return {
    play: ({ grid, audibleTrackIds, onEnded }) => {
      stop()
      // At the rate of the rendered audio: nothing is resampled on the way out.
      context ??= new AudioContext({ sampleRate: grid.sampleRate })
      void context.resume()
      const master = masterGain({ context, grid })
      const gains = trackGains({ grid, audibleTrackIds, master })
      // Read last: what is above takes time, and the lead must still be ahead.
      const startTime = context.currentTime + leadSeconds
      const end = endMarker({ context, time: startTime + lengthOf(grid) / grid.sampleRate })
      end.onended = () => {
        stop()
        onEnded()
      }
      playing = { startTime, gains, master, sources: [...scheduleSections({ context, grid, gains, startTime }), end] }
    },
    setAudibleTracks: (trackIds) => {
      if (context === undefined || playing === undefined) return
      const now = context.currentTime
      playing.gains.forEach((gain, trackId) => {
        gain.gain.setTargetAtTime(trackIds.includes(trackId) ? 1 : 0, now, gainSmoothingSeconds)
      })
    },
    stop,
    positionSeconds: () =>
      context === undefined || playing === undefined ? undefined : Math.max(0, context.currentTime - playing.startTime),
  }
}

// --- one level down ----------------------------------------------------------------------

const lengthOf = ({ sections }: Pick<RenderedGrid, 'sections'>): number =>
  sections.reduce((total, { length }) => total + length, 0)

type MasterGainInput = { readonly context: AudioContext; readonly grid: RenderedGrid }

// As loud as the export: turned down only when every track together would clip.
const masterGain = ({ context, grid }: MasterGainInput): GainNode => {
  const master = new GainNode(context, { gain: clippingGain(mixdownOf({ grid, plays: () => true })) })
  master.connect(context.destination)
  return master
}

type TrackGainsInput = {
  readonly grid: RenderedGrid
  readonly audibleTrackIds: readonly TrackId[]
  readonly master: GainNode
}

const trackGains = ({ grid, audibleTrackIds, master }: TrackGainsInput): ReadonlyMap<TrackId, GainNode> => {
  const trackIds = new Set(grid.sections.flatMap(({ tracks }) => tracks.map(({ trackId }) => trackId)))
  return new Map(
    [...trackIds].map((trackId) => {
      const gain = new GainNode(master.context, { gain: audibleTrackIds.includes(trackId) ? 1 : 0 })
      gain.connect(master)
      return [trackId, gain]
    }),
  )
}

type ScheduleInput = {
  readonly context: AudioContext
  readonly grid: RenderedGrid
  readonly gains: ReadonlyMap<TrackId, GainNode>
  readonly startTime: number
}

// Section starts are counted in samples from the start: no rounding piles up along the song.
const scheduleSections = ({ context, grid, gains, startTime }: ScheduleInput): readonly AudioScheduledSourceNode[] =>
  grid.sections.flatMap(({ tracks }, index) => {
    const time = startTime + lengthOf({ ...grid, sections: grid.sections.slice(0, index) }) / grid.sampleRate
    return tracks.flatMap(({ trackId, audio }) => {
      const gain = gains.get(trackId)
      if (audio.type === 'silent' || gain === undefined) return []
      const buffer = bufferOf({ context, channels: audio.channels, sampleRate: grid.sampleRate })
      const source = new AudioBufferSourceNode(context, { buffer })
      source.connect(gain)
      source.start(time)
      return [source]
    })
  })

type BufferOfInput = { readonly context: AudioContext; readonly channels: Channels; readonly sampleRate: number }

const bufferOf = ({ context, channels, sampleRate }: BufferOfInput): AudioBuffer => {
  const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 0, sampleRate)
  channels.forEach((samples, channel) => {
    // A copy onto a plain ArrayBuffer, as copyToChannel asks.
    buffer.copyToChannel(Float32Array.from(samples), channel)
  })
  return buffer
}

// A silent source that ends when the last section does: its `ended` event closes the playback.
const endMarker = ({ context, time }: { readonly context: AudioContext; readonly time: number }): ConstantSourceNode => {
  const marker = new ConstantSourceNode(context, { offset: 0 })
  marker.connect(context.destination)
  marker.start()
  marker.stop(time)
  return marker
}
