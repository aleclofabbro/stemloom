// Playing a rendered grid: every track of every section is a buffer started
// at its exact time on the audio clock, so tracks stay together and sections
// follow each other without a gap. Each track goes through its own gain, which
// volume, mute and solo move while it plays, then through the master gain the
// export uses too, then through a fader.
//
// When the grid changes while it plays, the new rendering takes over from the
// same point: it starts there on the audio clock while the old one fades out,
// a short crossfade between the two faders. A seek is the same crossfade, to
// another point of the same rendering: its buffers are made once and shared
// by every take of it, only the nodes are new. A single section can loop: every
// track's buffer repeats in step, until it is stopped. The audio context is
// created on the first play, from the user's click, as browsers require.

import type { TrackId } from '../../domain/grid.ts'
import type { TrackGains } from '../../domain/mix.ts'
import type { PlayPosition } from '../../domain/playPosition.ts'
import type { Channels } from './clip.ts'
import { fullMixOf, type RenderedGrid } from './gridRenderer.ts'
import { mixGain } from './samples.ts'

export type PlayGridInput = {
  readonly grid: RenderedGrid
  readonly trackGains: TrackGains
  /** Over and over, for a grid of one section (rendered with `renderLoop`); else once. */
  readonly loop: boolean
  /** Where in the grid it starts; for a loop, where in the loop. */
  readonly fromSeconds: number
  /** Called when the last section ends by itself, not on stop. */
  readonly onEnded: () => void
}

export type FollowInput = {
  /** The grid as it is now. */
  readonly grid: RenderedGrid
  readonly trackGains: TrackGains
  readonly loop: boolean
  /** Where the new grid goes on from, given how far the one playing has gone. */
  readonly positionAfter: (seconds: number) => PlayPosition
}

/** What became of a follow: the new grid plays on, or it had nothing left to play, or nothing was playing. */
export type FollowOutcome = { readonly type: 'following' } | { readonly type: 'ended' } | { readonly type: 'stopped' }

/** What became of a seek: the grid plays on from there, or nothing was playing. */
export type SeekOutcome = { readonly type: 'seeking' } | { readonly type: 'stopped' }

export type SongPlayer = {
  readonly play: (input: PlayGridInput) => void
  /** Swaps the grid that plays for a new rendering of it, from where it is. */
  readonly follow: (input: FollowInput) => FollowOutcome
  /** Jumps to a point of the grid that plays, without a click; in a loop, to a point of the loop. */
  readonly seek: (seconds: number) => SeekOutcome
  /** Volume, mute and solo, also while playing. */
  readonly setTrackGains: (gains: TrackGains) => void
  readonly stop: () => void
  /** Seconds played so far; undefined when nothing plays. */
  readonly positionSeconds: () => number | undefined
}

// Scheduling a little ahead leaves the audio thread time to pick the buffers up.
const leadSeconds = 0.06
// Short enough to feel instant, long enough not to click.
const gainSmoothingSeconds = 0.01
// One rendering into the next: they hold the same audio where nothing changed, so a linear fade keeps the level.
// A seek joins two points of the same audio: as short, it is heard as a cut without the click.
const crossfadeSeconds = 0.03
// A stop fades out this fast rather than cut the waveform.
const stopFadeSeconds = 0.015

export const createSongPlayer = (): SongPlayer => {
  let context: AudioContext | undefined
  let current: Take | undefined
  // Takes fading out, until the audio clock passes `until`.
  let leaving: readonly { readonly take: Take; readonly until: number }[] = []
  let onEnded = (): void => undefined
  // Volume, mute and solo as last set: a seek's new take starts with them.
  let gainsNow: TrackGains = {}

  const live = (): readonly Take[] => [...leaving.map(({ take }) => take), ...(current === undefined ? [] : [current])]

  const retire = ({ take, at, seconds }: FadeOutInput) => {
    fadeOut({ take, at, seconds })
    leaving = [...leaving.filter(({ until }) => until > at), { take, until: at + seconds }]
  }

  const stop = () => {
    if (context === undefined) return
    const at = context.currentTime
    live().forEach((take) => {
      fadeOut({ take, at, seconds: stopFadeSeconds })
    })
    leaving = []
    current = undefined
  }

  const contextFor = (grid: RenderedGrid): AudioContext => {
    // At the rate of the rendered audio: nothing is resampled on the way out.
    context ??= new AudioContext({ sampleRate: grid.sampleRate })
    void context.resume()
    return context
  }

  const begin = ({ audio, trackGains, at, fromSeconds, fadeIn }: BeginInput): Take => {
    const take = startTake({ nodes: wireTake({ audio, trackGains }), startTime: at, fromSeconds })
    if (fadeIn) {
      take.fader.gain.setValueAtTime(0, at)
      take.fader.gain.linearRampToValueAtTime(1, at + crossfadeSeconds)
    }
    if (take.end !== undefined)
      take.end.onended = () => {
        if (current !== take) return
        stop()
        onEnded()
      }
    return take
  }

  return {
    play: ({ grid, trackGains, loop, fromSeconds, onEnded: ended }) => {
      stop()
      onEnded = ended
      gainsNow = trackGains
      const output = contextFor(grid)
      const audio = prepareAudio({ context: output, grid, loop })
      // Read last: what is above takes time, and the lead must still be ahead.
      current = begin({ audio, trackGains, at: output.currentTime + leadSeconds, fromSeconds, fadeIn: false })
    },
    follow: ({ grid, trackGains, loop, positionAfter }) => {
      if (context === undefined || current === undefined) return { type: 'stopped' }
      gainsNow = trackGains
      const audio = prepareAudio({ context, grid, loop })
      const at = context.currentTime + leadSeconds
      const position = positionAfter(positionOf({ take: current, time: at }))
      retire({ take: current, at, seconds: position.type === 'ended' ? stopFadeSeconds : crossfadeSeconds })
      current = undefined
      if (position.type === 'ended') return position
      current = begin({ audio, trackGains, at, fromSeconds: position.seconds, fadeIn: true })
      return { type: 'following' }
    },
    seek: (seconds) => {
      if (context === undefined || current === undefined) return { type: 'stopped' }
      const at = context.currentTime + leadSeconds
      const { audio } = current
      retire({ take: current, at, seconds: crossfadeSeconds })
      current = begin({ audio, trackGains: gainsNow, at, fromSeconds: seconds, fadeIn: true })
      return { type: 'seeking' }
    },
    setTrackGains: (trackGains) => {
      gainsNow = trackGains
      if (context === undefined) return
      const now = context.currentTime
      live().forEach(({ gains }) => {
        gains.forEach((gain, trackId) => {
          gain.gain.setTargetAtTime(trackGains[trackId] ?? 0, now, gainSmoothingSeconds)
        })
      })
    },
    stop,
    positionSeconds: () =>
      context === undefined || current === undefined ? undefined : positionOf({ take: current, time: context.currentTime }),
  }
}

// --- one level down: takes ------------------------------------------------------------------

/** A rendering of the grid as audio buffers, made once: every take of it, seeks included, plays them. */
type PreparedAudio = {
  readonly context: AudioContext
  readonly grid: RenderedGrid
  readonly buffers: readonly (readonly SectionBuffer[])[]
  readonly loop: boolean
}

/** The nodes of one take: they fade out with it, so each take has its own. */
type TakeNodes = {
  readonly audio: PreparedAudio
  readonly gains: ReadonlyMap<TrackId, GainNode>
  readonly fader: GainNode
}

type SectionBuffer = { readonly trackId: TrackId; readonly buffer: AudioBuffer }

/** A rendering of the grid started on the audio clock. */
type Take = {
  readonly audio: PreparedAudio
  /** When `fromSeconds` of the grid plays, on the audio clock. */
  readonly startTime: number
  readonly fromSeconds: number
  readonly sources: readonly AudioScheduledSourceNode[]
  /** Ends with the grid; none for a loop, which ends only when stopped. */
  readonly end: ConstantSourceNode | undefined
  /** For a loop: its length, which the position goes round. */
  readonly loopSeconds: number | undefined
  readonly gains: ReadonlyMap<TrackId, GainNode>
  readonly fader: GainNode
}

type BeginInput = {
  readonly audio: PreparedAudio
  readonly trackGains: TrackGains
  readonly at: number
  readonly fromSeconds: number
  readonly fadeIn: boolean
}

type PrepareAudioInput = { readonly context: AudioContext; readonly grid: RenderedGrid; readonly loop: boolean }

// The slow part, done before the start time is read: copying every buffer.
const prepareAudio = ({ context, grid, loop }: PrepareAudioInput): PreparedAudio => {
  const buffers = grid.sections.map(({ tracks }) =>
    tracks.flatMap(({ trackId, audio }) =>
      audio.type === 'silent' ? [] : [{ trackId, buffer: bufferOf({ context, channels: audio.channels, sampleRate: grid.sampleRate }) }],
    ),
  )
  // Buffers loop in step only when there is one section: each of its tracks is as long as it.
  return { context, grid, buffers, loop: loop && grid.sections.length === 1 }
}

type WireTakeInput = { readonly audio: PreparedAudio; readonly trackGains: TrackGains }

// Quick: a gain per track, the master gain, the fader.
const wireTake = ({ audio, trackGains }: WireTakeInput): TakeNodes => {
  const { context, grid } = audio
  const fader = new GainNode(context, { gain: 1 })
  fader.connect(context.destination)
  const master = new GainNode(context, { gain: mixGain(fullMixOf(grid)) })
  master.connect(fader)
  return { audio, gains: trackGainNodes({ grid, trackGains, master }), fader }
}

type StartTakeInput = { readonly nodes: TakeNodes; readonly startTime: number; readonly fromSeconds: number }

const startTake = ({ nodes, startTime, fromSeconds }: StartTakeInput): Take => {
  const { audio, gains, fader } = nodes
  const { context, grid, loop } = audio
  const length = lengthOf(grid.sections)
  const from = Math.round(Math.max(0, fromSeconds) * grid.sampleRate) % Math.max(1, length)
  const sources = scheduleSections({ nodes, startTime, from })
  const end = loop ? undefined : endMarker({ context, time: startTime + (length - from) / grid.sampleRate })
  const loopSeconds = loop ? length / grid.sampleRate : undefined
  return { audio, startTime, fromSeconds: from / grid.sampleRate, sources, end, loopSeconds, gains, fader }
}

type PositionOfInput = { readonly take: Take; readonly time: number }

const positionOf = ({ take, time }: PositionOfInput): number => {
  const played = Math.max(0, take.fromSeconds + time - take.startTime)
  return take.loopSeconds === undefined ? played : played % take.loopSeconds
}

type FadeOutInput = { readonly take: Take; readonly at: number; readonly seconds: number }

// Down to silence from `at`, then every node stopped and let go.
const fadeOut = ({ take, at, seconds }: FadeOutInput): void => {
  const { fader, sources, end, gains } = take
  if (end !== undefined) end.onended = null
  fader.gain.cancelScheduledValues(at)
  fader.gain.setValueAtTime(fader.gain.value, at)
  fader.gain.linearRampToValueAtTime(0, at + seconds)
  const over = at + seconds + gainSmoothingSeconds
  const ending = end === undefined ? sources : [...sources, end]
  ending.forEach((source) => {
    source.stop(over)
  })
  const context = fader.context
  setTimeout(
    () => {
      ;[...ending, ...gains.values(), fader].forEach((node) => {
        node.disconnect()
      })
    },
    (over - context.currentTime + cleanUpDelaySeconds) * 1000,
  )
}

// Past the stop, before the nodes are let go.
const cleanUpDelaySeconds = 0.2

// --- one level further down: nodes -------------------------------------------------------------

const lengthOf = (sections: RenderedGrid['sections']): number => sections.reduce((total, { length }) => total + length, 0)

type TrackGainNodesInput = { readonly grid: RenderedGrid; readonly trackGains: TrackGains; readonly master: GainNode }

const trackGainNodes = ({ grid, trackGains, master }: TrackGainNodesInput): ReadonlyMap<TrackId, GainNode> => {
  const trackIds = new Set(grid.sections.flatMap(({ tracks }) => tracks.map(({ trackId }) => trackId)))
  return new Map(
    [...trackIds].map((trackId) => {
      const gain = new GainNode(master.context, { gain: trackGains[trackId] ?? 0 })
      gain.connect(master)
      return [trackId, gain]
    }),
  )
}

type ScheduleInput = {
  readonly nodes: TakeNodes
  readonly startTime: number
  /** The sample of the grid that plays at the start time. */
  readonly from: number
}

// Section starts are counted in samples from the start: no rounding piles up
// along the song. A section already over is skipped, the one under way starts
// part way in.
const scheduleSections = ({ nodes, startTime, from }: ScheduleInput): readonly AudioScheduledSourceNode[] => {
  const { audio, gains } = nodes
  const { context, grid, buffers, loop } = audio
  return grid.sections.flatMap(({ length }, index) => {
    const sectionStart = lengthOf(grid.sections.slice(0, index))
    if (sectionStart + length <= from) return []
    const time = startTime + Math.max(0, sectionStart - from) / grid.sampleRate
    const offset = Math.max(0, from - sectionStart) / grid.sampleRate
    return (buffers[index] ?? []).flatMap(({ trackId, buffer }) => {
      const gain = gains.get(trackId)
      if (gain === undefined) return []
      const source = new AudioBufferSourceNode(context, { buffer, loop })
      source.connect(gain)
      source.start(time, offset)
      return [source]
    })
  })
}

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
