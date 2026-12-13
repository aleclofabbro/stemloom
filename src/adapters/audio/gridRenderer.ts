// Executing a render plan: every cell becomes the audio of its track for the
// whole section, on sample boundaries, so that the tracks of a section and the
// sections of a song line up exactly. One pass of each loop is fitted once
// (stretched and transposed, the slow part) and kept; laying it along a
// section is a copy. The player schedules the result, the export mixes it.
//
// Plain sample arrays in and out: decoding and stretching come in as ports,
// so this runs in Node for the tests.

import type { AudioId } from '../../domain/fragment.ts'
import type { SectionId, TrackId } from '../../domain/grid.ts'
import { semitonesOf } from '../../domain/key.ts'
import type { CellPlan, GridPlan, LoopFit, LoopSource, SectionPlan } from '../../domain/renderPlan.ts'
import type { Channels } from './clip.ts'
import { createLruCache, type LruCache } from './lruCache.ts'
import { concatChannels, mixChannels, samplesOf, stereoOf, tileLoop, type Placement } from './samples.ts'

// --- ports -----------------------------------------------------------------------------------

/** The decoded audio of a fragment, and where its first sound is. */
export type LoopAudio =
  | { readonly type: 'decoded'; readonly channels: Channels; readonly audibleStartSeconds: number }
  | { readonly type: 'missing' }
  | { readonly type: 'undecodable'; readonly message: string }

export type StretchInput = {
  /** From the first sound on; past their end, silence. */
  readonly channels: Channels
  readonly sampleRate: number
  /** Seconds of input played per second of output. */
  readonly rate: number
  readonly semitones: number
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
  readonly render: (plan: GridPlan) => Promise<RenderedGrid>
  /** After the project is replaced: the same ids may now name other audio. */
  readonly forgetAll: () => void
}

export const channelCount = 2

// About 200 MB of fitted loops, in stereo 32-bit floats at 44.1 kHz.
const fittedLoopsBudgetSeconds = 600

export const createGridRenderer = (ports: GridRendererPorts): GridRenderer => {
  const rendering: Rendering = { ...ports, fittedLoops: createLruCache({ budget: fittedLoopsBudgetSeconds }) }
  return {
    render: (plan) => renderGrid({ rendering, plan }),
    forgetAll: rendering.fittedLoops.clear,
  }
}

export type MixdownInput = {
  readonly grid: RenderedGrid
  /** Which tracks are heard. */
  readonly plays: (trackId: TrackId) => boolean
}

/** The sections one after the other, each with its tracks summed. */
export const mixdownOf = ({ grid, plays }: MixdownInput): Channels =>
  concatChannels({
    parts: grid.sections.map(({ tracks, length }) =>
      mixChannels({
        tracks: tracks.flatMap(({ trackId, audio }) => (audio.type === 'audible' && plays(trackId) ? [audio.channels] : [])),
        length,
        channelCount,
      }),
    ),
    channelCount,
  })

// --- one level down: sections and cells ---------------------------------------------------

type Rendering = GridRendererPorts & { readonly fittedLoops: LruCache<FittedLoop> }

/** One pass of a loop at the tempo and key of its section, or silence when its audio is left out. */
type FittedLoop = { readonly audio: TrackAudio; readonly leftOut: readonly LeftOutLoop[] }

type RenderGridInput = { readonly rendering: Rendering; readonly plan: GridPlan }

const renderGrid = async ({ rendering, plan }: RenderGridInput): Promise<RenderedGrid> => {
  const sections = await Promise.all(plan.map((section) => renderSection({ rendering, section })))
  return {
    sampleRate: rendering.sampleRate,
    sections: sections.map(({ section }) => section),
    leftOut: uniqueByName(sections.flatMap(({ leftOut }) => leftOut)),
  }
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
      channels: tileLoop({
        loop: audio.channels,
        placements: placementsOf({ fit: cell.fit, sampleRate }),
        length,
        fadeSamples: samplesOf({ seconds: edgeFadeSeconds, sampleRate }),
      }),
    },
    leftOut,
  }
}

const silent: TrackAudio = { type: 'silent' }

// Long enough to hide the step where a pass is cut, short enough to keep the last hit.
const edgeFadeSeconds = 0.003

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
// it. Not the repetitions: a longer section reuses the same pass.
const fittedLoopOf = ({ rendering, source, fit }: FitInput): Promise<FittedLoop> =>
  rendering.fittedLoops.get({
    key: JSON.stringify([source, fit.rate, semitonesOf(fit.transposition), fit.sourceSeconds, fit.periodSeconds]),
    cost: fit.periodSeconds,
    load: () => fitLoopAudio({ rendering, source, fit }),
  })

const fitLoopAudio = async ({ rendering, source, fit }: FitInput): Promise<FittedLoop> => {
  const { audio, leftOut } = await sourceAudioOf({ rendering, source })
  if (audio.type === 'silent') return { audio, leftOut }
  const { sampleRate } = rendering
  const played = samplesOf({ seconds: fit.sourceSeconds, sampleRate })
  const channels = audio.channels.map((samples) => samples.subarray(0, played))
  const semitones = semitonesOf(fit.transposition)
  // A loop already at the tempo and key of its section is copied, not processed.
  if (isUnchanged({ rate: fit.rate, semitones })) return { audio: { type: 'audible', channels }, leftOut }
  const length = Math.min(samplesOf({ seconds: fit.periodSeconds, sampleRate }), Math.round(played / fit.rate))
  const stretched = await rendering.stretch({ channels, sampleRate, rate: fit.rate, semitones, length })
  return { audio: { type: 'audible', channels: stretched }, leftOut }
}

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
      return { audio: { type: 'audible', channels: mixdownOf({ grid, plays: () => true }) }, leftOut: grid.leftOut }
    }
  }
}

const uniqueByName = (loops: readonly LeftOutLoop[]): readonly LeftOutLoop[] =>
  loops.filter((loop, index) => loops.findIndex(({ name }) => name === loop.name) === index)
