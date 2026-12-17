// Executing a render plan: every cell becomes the audio of its track for the
// whole section, on sample boundaries, so that the tracks of a section and the
// sections of a song line up exactly. One pass of each loop is fitted once
// (stretched and transposed, the slow part) and kept; laying it along a
// section is a copy, at the gain its cell and clip play it at. Where passes and sections meet, the step in the waveform
// is eased, so that nothing clicks. The player schedules the result, the
// export mixes it.
//
// Plain sample arrays in and out: decoding and stretching come in as ports,
// so this runs in Node for the tests.

import type { AudioId } from '../../domain/fragment.ts'
import type { SectionId, TrackId } from '../../domain/grid.ts'
import {
  gainDbOf,
  keepsFormants,
  passesOf,
  shiftOf,
  type CellPlan,
  type GridPlan,
  type LoopFit,
  type LoopSource,
  type SectionPlan,
} from '../../domain/renderPlan.ts'
import type { Channels } from './clip.ts'
import { createLruCache, type LruCache } from './lruCache.ts'
import {
  concatChannels,
  easeSeam,
  gainOfDecibels,
  mixChannels,
  samplesOf,
  scaled,
  stereoOf,
  tileLoop,
  type Placement,
} from './samples.ts'

// --- ports -----------------------------------------------------------------------------------

/** The decoded audio of a fragment, and where its first sound is. */
export type LoopAudio =
  | { readonly type: 'decoded'; readonly channels: Channels; readonly audibleStartSeconds: number }
  | { readonly type: 'missing' }
  | { readonly type: 'undecodable'; readonly message: string }

/**
 * What a pass of a loop sits between when it plays: the same loop, before and
 * after (it fills its bars, and repeats), or silence (it is shorter).
 */
export type PassSurroundings = 'repeats' | 'silence'

export type StretchInput = {
  /** One pass of the loop, from its first sound on. */
  readonly channels: Channels
  /** Given to the stretcher around the pass, so that its edges come out as whole as its middle. */
  readonly surroundings: PassSurroundings
  readonly sampleRate: number
  /** Seconds of input played per second of output. */
  readonly rate: number
  readonly semitones: number
  /** Whether the shift keeps the formants: a voice stays the same voice. */
  readonly formants: boolean
  /** How many samples of output to give. */
  readonly length: number
}

/** Changes tempo and pitch independently. */
export type Stretch = (input: StretchInput) => Promise<Channels>

export type GridRendererPorts = {
  readonly loopAudioOf: (audioId: AudioId) => Promise<LoopAudio>
  readonly stretch: Stretch
  /** The rate of the decoded audio, and of everything rendered from it. */
  readonly sampleRate: number
}

// --- what comes out ---------------------------------------------------------------------------

export type TrackAudio = { readonly type: 'silent' } | { readonly type: 'audible'; readonly channels: Channels }

export type RenderedTrack = { readonly trackId: TrackId; readonly audio: TrackAudio }

export type RenderedSection = {
  readonly sectionId: SectionId
  /** In samples: every audible track is this long. */
  readonly length: number
  readonly tracks: readonly RenderedTrack[]
}

/** A loop that plays as silence because its audio could not be had. */
export type LeftOutLoop = { readonly name: string; readonly reason: 'missing' | 'undecodable' }

export type RenderedGrid = {
  readonly sampleRate: number
  /** In the order they play, one right after the other. */
  readonly sections: readonly RenderedSection[]
  readonly leftOut: readonly LeftOutLoop[]
}

export type GridRenderer = {
  /** The sections as they are heard on their own: out of silence, and back into it. */
  readonly render: (plan: GridPlan) => Promise<RenderedGrid>
  /** The sections as they are heard over and over: the end joined to the start. */
  readonly renderLoop: (plan: GridPlan) => Promise<RenderedGrid>
  /** After the project is replaced: the same ids may now name other audio. */
  readonly forgetAll: () => void
}

export const channelCount = 2

// About 200 MB of fitted loops, in stereo 32-bit floats at 44.1 kHz.
const fittedLoopsBudgetSeconds = 600

export const createGridRenderer = (ports: GridRendererPorts): GridRenderer => {
  const rendering: Rendering = { ...ports, fittedLoops: createLruCache({ budget: fittedLoopsBudgetSeconds }) }
  return {
    render: async (plan) => withSilentEdges(await renderGrid({ rendering, plan })),
    renderLoop: async (plan) => withJoinedEdges(await renderGrid({ rendering, plan })),
    forgetAll: rendering.fittedLoops.clear,
  }
}

export type MixdownInput = {
  readonly grid: RenderedGrid
  /** How loud each track is heard: 0 for a track left out. */
  readonly gainOf: (trackId: TrackId) => number
}

/** The sections one after the other, each with its tracks summed. */
export const mixdownOf = ({ grid, gainOf }: MixdownInput): Channels =>
  concatChannels({
    parts: grid.sections.map(({ tracks, length }) =>
      mixChannels({
        tracks: tracks.flatMap(({ trackId, audio }) =>
          audio.type === 'audible' ? [{ channels: audio.channels, gain: gainOf(trackId) }] : [],
        ),
        length,
        channelCount,
      }),
    ),
    channelCount,
  })

/** Every track at full level: what the master's gain is measured on, whatever is muted. */
export const fullMixOf = (grid: RenderedGrid): Channels => mixdownOf({ grid, gainOf: () => 1 })

// The end runs into the start, as when the grid plays again right after itself.
const withJoinedEdges = (grid: RenderedGrid): RenderedGrid => {
  const width = samplesOf({ seconds: seamSeconds, sampleRate: grid.sampleRate })
  easeTracksAcross({ before: grid.sections.at(-1), after: grid.sections[0], width })
  return grid
}

// --- one level down: sections and cells ---------------------------------------------------

type Rendering = GridRendererPorts & { readonly fittedLoops: LruCache<FittedLoop> }

/** One pass of a loop at the tempo and key of its section, or silence when its audio is left out. */
type FittedLoop = { readonly audio: TrackAudio; readonly leftOut: readonly LeftOutLoop[] }

type RenderGridInput = { readonly rendering: Rendering; readonly plan: GridPlan }

// A section that repeats is rendered once per pass, each with audio of its
// own: the seams are eased in place. The passes joined, each into the next;
// the two outer edges are left for whoever plays the grid: silence around a
// song, the same loop around a nested one.
const renderGrid = async ({ rendering, plan }: RenderGridInput): Promise<RenderedGrid> => {
  const sections = await Promise.all(passesOf(plan).map(({ section }) => renderSection({ rendering, section })))
  const rendered = sections.map(({ section }) => section)
  joinSections({ sections: rendered, width: seamSamplesOf(rendering) })
  return {
    sampleRate: rendering.sampleRate,
    sections: rendered,
    leftOut: uniqueByName(sections.flatMap(({ leftOut }) => leftOut)),
  }
}

// Out of silence at the start, back into it at the end.
const withSilentEdges = (grid: RenderedGrid): RenderedGrid => {
  const width = samplesOf({ seconds: seamSeconds, sampleRate: grid.sampleRate })
  easeTracksAcross({ before: undefined, after: grid.sections[0], width })
  easeTracksAcross({ before: grid.sections.at(-1), after: undefined, width })
  return grid
}

type RenderSectionInput = { readonly rendering: Rendering; readonly section: SectionPlan }

type SectionOutcome = { readonly section: RenderedSection; readonly leftOut: readonly LeftOutLoop[] }

const renderSection = async ({ rendering, section }: RenderSectionInput): Promise<SectionOutcome> => {
  const length = samplesOf({ seconds: section.seconds, sampleRate: rendering.sampleRate })
  const cells = await Promise.all(section.tracks.map(({ cell }) => renderCell({ rendering, cell, length })))
  return {
    section: {
      sectionId: section.sectionId,
      length,
      tracks: section.tracks.map(({ trackId }, index) => ({ trackId, audio: cells[index]?.audio ?? silent })),
    },
    leftOut: cells.flatMap(({ leftOut }) => leftOut),
  }
}

type RenderCellInput = { readonly rendering: Rendering; readonly cell: CellPlan; readonly length: number }

const renderCell = async ({ rendering, cell, length }: RenderCellInput): Promise<FittedLoop> => {
  if (cell.type !== 'loop') return { audio: silent, leftOut: [] }
  const { audio, leftOut } = await fittedLoopOf({ rendering, source: cell.source, fit: cell.fit })
  if (audio.type === 'silent') return { audio, leftOut }
  const { sampleRate } = rendering
  return {
    audio: {
      type: 'audible',
      channels: scaled({
        channels: tileLoop({
          loop: audio.channels,
          placements: placementsOf({ fit: cell.fit, sampleRate }),
          length,
          seamSamples: seamSamplesOf(rendering),
        }),
        gain: gainOfDecibels(gainDbOf(cell.fit)),
      }),
    },
    leftOut,
  }
}

const silent: TrackAudio = { type: 'silent' }

// Long enough to turn a step into a slope too low to click, short enough to stay within the beat.
const seamSeconds = 0.004

const seamSamplesOf = ({ sampleRate }: Pick<Rendering, 'sampleRate'>): number =>
  samplesOf({ seconds: seamSeconds, sampleRate })

type PlacementsInput = { readonly fit: LoopFit; readonly sampleRate: number }

// Each pass ends where the next begins, to the sample: both edges are rounded
// from the same seconds.
const placementsOf = ({ fit, sampleRate }: PlacementsInput): readonly Placement[] =>
  fit.repetitions.map(({ startSeconds, seconds }) => {
    const start = samplesOf({ seconds: startSeconds, sampleRate })
    return { start, length: samplesOf({ seconds: startSeconds + seconds, sampleRate }) - start }
  })

// --- one level further down: fitting one pass of a loop -----------------------------------

type FitInput = { readonly rendering: Rendering; readonly source: LoopSource; readonly fit: LoopFit }

// Kept by what the pass depends on: the source, the stretch and how much of
// it. Not the repetitions: a longer section reuses the same pass; nor the
// gain, laid on as the pass is tiled. A loop stretched to its bars and the same
// loop kept as cut differ in both.
const fittedLoopOf = ({ rendering, source, fit }: FitInput): Promise<FittedLoop> =>
  rendering.fittedLoops.get({
    key: JSON.stringify([source, fit.rate, shiftOf(fit), keepsFormants(fit), fit.sourceSeconds, fit.periodSeconds]),
    cost: fit.periodSeconds,
    load: () => fitLoopAudio({ rendering, source, fit }),
  })

const fitLoopAudio = async ({ rendering, source, fit }: FitInput): Promise<FittedLoop> => {
  const { audio, leftOut } = await sourceAudioOf({ rendering, source })
  if (audio.type === 'silent') return { audio, leftOut }
  const { sampleRate } = rendering
  const played = samplesOf({ seconds: fit.sourceSeconds, sampleRate })
  const channels = audio.channels.map((samples) => samples.subarray(0, played))
  const semitones = shiftOf(fit)
  // A loop already at the tempo and key of its section is copied, not processed.
  if (isUnchanged({ rate: fit.rate, semitones })) return { audio: { type: 'audible', channels }, leftOut }
  const length = Math.min(samplesOf({ seconds: fit.periodSeconds, sampleRate }), Math.round(played / fit.rate))
  const surroundings = surroundingsOf(fit)
  const formants = keepsFormants(fit)
  const stretched = await rendering.stretch({ channels, surroundings, sampleRate, rate: fit.rate, semitones, formants, length })
  return { audio: { type: 'audible', channels: stretched }, leftOut }
}

// A loop a few milliseconds short of its bars (an edge trimmed as silence) still fills them.
const fillTolerance = 0.01

const surroundingsOf = ({ sourceSeconds, periodSeconds, rate }: LoopFit): PassSurroundings =>
  sourceSeconds >= periodSeconds * rate - fillTolerance ? 'repeats' : 'silence'

// Rates this close to 1 differ by rounding only: over a minute, less than three samples.
const rateTolerance = 1e-6

const isUnchanged = ({ rate, semitones }: { readonly rate: number; readonly semitones: number }): boolean =>
  Math.abs(rate - 1) < rateTolerance && semitones === 0

type SourceAudioInput = { readonly rendering: Rendering; readonly source: LoopSource }

// The loop at its own tempo, from its first sound.
const sourceAudioOf = async ({ rendering, source }: SourceAudioInput): Promise<FittedLoop> => {
  switch (source.type) {
    case 'fragment': {
      const loop = await rendering.loopAudioOf(source.audioId)
      if (loop.type !== 'decoded') return { audio: silent, leftOut: [{ name: source.name, reason: loop.type }] }
      const start = samplesOf({ seconds: loop.audibleStartSeconds, sampleRate: rendering.sampleRate })
      return { audio: { type: 'audible', channels: stereoOf(loop.channels).map((samples) => samples.subarray(start)) }, leftOut: [] }
    }
    case 'nested': {
      const grid = await renderGrid({ rendering, plan: source.sections })
      const gainOf = (trackId: TrackId) => source.gains[trackId] ?? 1
      return { audio: { type: 'audible', channels: mixdownOf({ grid, gainOf }) }, leftOut: grid.leftOut }
    }
  }
}

// --- one level further down: seams between sections ---------------------------------------

type JoinSectionsInput = { readonly sections: readonly RenderedSection[]; readonly width: number }

// Each track eased from one section into the next, in place.
const joinSections = ({ sections, width }: JoinSectionsInput): void => {
  sections.slice(1).forEach((after, index) => {
    easeTracksAcross({ before: sections[index], after, width })
  })
}

type EaseTracksAcrossInput = {
  /** Undefined: silence before. */
  readonly before: RenderedSection | undefined
  /** Undefined: silence after. */
  readonly after: RenderedSection | undefined
  readonly width: number
}

const easeTracksAcross = ({ before, after, width }: EaseTracksAcrossInput): void => {
  const trackIds = new Set([...(before?.tracks ?? []), ...(after?.tracks ?? [])].map(({ trackId }) => trackId))
  trackIds.forEach((trackId) => {
    const left = channelsOfTrack({ section: before, trackId })
    const right = channelsOfTrack({ section: after, trackId })
    for (let channel = 0; channel < channelCount; channel++) {
      easeSeam({ before: left?.[channel], after: right?.[channel], width })
    }
  })
}

type ChannelsOfTrackInput = { readonly section: RenderedSection | undefined; readonly trackId: TrackId }

const channelsOfTrack = ({ section, trackId }: ChannelsOfTrackInput): Channels | undefined => {
  const audio = section?.tracks.find((track) => track.trackId === trackId)?.audio
  return audio?.type === 'audible' ? audio.channels : undefined
}

const uniqueByName = (loops: readonly LeftOutLoop[]): readonly LeftOutLoop[] =>
  loops.filter((loop, index) => loops.findIndex(({ name }) => name === loop.name) === index)
