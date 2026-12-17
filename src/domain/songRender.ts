// "Render with ElevenMusic": the song of the grid, played again by the music
// model. The mechanical mix is uploaded, then composed again from a plan that
// keeps the inside of every section and asks for a short generated transition
// across the joints between sections. Here is what is pure in that: the parts
// of the song, the plan, what it should cost, and what the song rendered is
// known to be. Milliseconds are whole, as the API wants them.

import { cellAt, playedSectionsOf, repeatOf, sectionSeconds, type Grid, type GridWithinInput, type PlayedSection, type Section } from './grid.ts'
import { commonTime } from './bars.ts'
import { unknownMetadata, type Fragment, type FragmentMetadata } from './fragment.ts'
import type { Genre } from './genre.ts'
import { keyName, keySpokenName, shareNotes, unknownKey, type KeyState } from './key.ts'
import { declared, declaredIfAny, unknown, valueOf } from './known.ts'
import { failed, ok, type Result } from './result.ts'

// --- the limits of the API (reference read on 13 Dec 2026) ---------------------------------------

export const renderLimits = {
  /** The shortest chunk the model generates: the length of every transition. */
  transitionMs: 3_000,
  /** The shortest piece of the uploaded song a plan can keep. */
  keptMinMs: 50,
  /** Kept and generated chunks together. */
  maxChunks: 30,
  maxSongMs: 600_000,
} as const

/** Kept pieces and transitions alternate: 15 pieces around 14 transitions make 29 chunks. */
export const maxTransitions = Math.floor((renderLimits.maxChunks - 1) / 2)

// --- the song, as the model is told about it -------------------------------------------------------

/** A section with all its passes: what lies between two joints. */
export type SongPart = {
  readonly name: string
  /** Every pass of the section. */
  readonly seconds: number
  readonly bpm: number
  readonly key: KeyState
  /** The genre most of its loops declare, when any does. */
  readonly genre: Genre | undefined
}

export type SongPartsInput = GridWithinInput & { readonly library: readonly Fragment[] }

/** A section repeated ×N is one part: its passes are the same music, there is no joint to bridge. */
export const songPartsOf = ({ grid, within, library }: SongPartsInput): readonly SongPart[] =>
  playedSectionsOf({ grid, within }).map((section) => ({
    name: section.name,
    seconds: sectionSeconds(section) * repeatOf(section),
    bpm: section.tempo.bpm,
    key: section.key,
    genre: mostCommon(genresIn({ section, grid, library })),
  }))

// --- what the rendered song is known to be ---------------------------------------------------------------

/**
 * What the grid says of the song rendered from it, declared by the grid: its
 * tempo and its bars when every section has the same tempo, its key when every
 * section is in the same one, 4/4 as every section is. The rest is unknown:
 * the genre is the loops', not the grid's.
 */
export const renderedSongMetadataOf = ({ grid, within }: GridWithinInput): FragmentMetadata => {
  const by = 'grid'
  const sections = playedSectionsOf({ grid, within })
  const bpm = theOnly({ values: sections.map(({ tempo }) => tempo.bpm), same: (a, b) => a === b })
  const key = theOnly({ values: sections.map(({ key }) => key), same: (a, b) => sameKeyName({ a, b }) }) ?? unknownKey
  return {
    ...unknownMetadata,
    bpm: declaredIfAny({ value: bpm, by }),
    bars: declaredIfAny({ value: bpm === undefined ? undefined : barsOfAllPasses(sections), by }),
    meter: sections.length === 0 ? unknown : declared({ value: commonTime, by }),
    key: declaredIfAny({ value: key.type === 'declared' ? key.key : undefined, by }),
  }
}

type TheOnlyInput<T> = { readonly values: readonly T[]; readonly same: (a: T, b: T) => boolean }

// The value every one has; undefined when they differ, or when there are none.
const theOnly = <T>({ values, same }: TheOnlyInput<T>): T | undefined => {
  const [first] = values
  return first !== undefined && values.every((each) => same(each, first)) ? first : undefined
}

// The very same key: A minor and C major share their notes, but are not one key.
const sameKeyName = ({ a, b }: { readonly a: KeyState; readonly b: KeyState }): boolean =>
  a.type === 'declared' && b.type === 'declared' ? keyName(a.key) === keyName(b.key) : a.type === b.type

const barsOfAllPasses = (sections: readonly PlayedSection[]): number =>
  sections.reduce((total, section) => total + section.bars * repeatOf(section), 0)

// --- the plan ----------------------------------------------------------------------------------------

export type RenderChunk =
  /** A stretch of the uploaded mix, for the model to play as it is. */
  | { readonly type: 'kept'; readonly startMs: number; readonly endMs: number }
  /** A stretch the model writes anew, across a joint: it takes the place of the mix from start to end. */
  | {
      readonly type: 'transition'
      readonly startMs: number
      readonly endMs: number
      /** The section tag and a direction, in the lyrics field: nothing to sing. */
      readonly text: string
      readonly styles: readonly string[]
      readonly avoid: readonly string[]
    }

/** Why a joint gets no transition: it stays as the mix has it. */
export type LeftJointReason =
  /** Less than a transition away from another one, or from an end of the song. */
  | 'no_room'
  /** The plan is full: the joints where the music changes most went first. */
  | 'over_limit'

export type LeftJoint = {
  readonly atMs: number
  readonly before: string
  readonly after: string
  readonly reason: LeftJointReason
}

export type SongRenderPlan = {
  readonly totalMs: number
  /** In order, end to start, from 0 to the end of the song. */
  readonly chunks: readonly RenderChunk[]
  readonly transitions: number
  readonly leftJoints: readonly LeftJoint[]
}

export type RenderProblem =
  /** One section, or none: nothing to bridge. */
  | { readonly type: 'no_joints' }
  /** Joints, but none with a transition's length of music on both sides. */
  | { readonly type: 'no_room_for_transitions'; readonly transitionSeconds: number }
  | { readonly type: 'song_too_long'; readonly maxSeconds: number }

export const planSongRender = (parts: readonly SongPart[]): Result<SongRenderPlan, RenderProblem> => {
  const totalMs = Math.floor(parts.reduce((total, { seconds }) => total + seconds, 0) * 1000)
  const joints = jointsOf(parts)
  if (joints.length === 0) return failed({ type: 'no_joints' })
  if (totalMs > renderLimits.maxSongMs) return failed({ type: 'song_too_long', maxSeconds: renderLimits.maxSongMs / 1000 })
  const { bridged, left } = chooseJoints({ joints, totalMs })
  if (bridged.length === 0)
    return failed({ type: 'no_room_for_transitions', transitionSeconds: renderLimits.transitionMs / 1000 })
  return ok({ totalMs, chunks: chunksAround({ bridged, totalMs }), transitions: bridged.length, leftJoints: left })
}

// --- what it should cost -----------------------------------------------------------------------------

/**
 * Measured on Starter, 13 Dec 2026: about 900 credits per minute of music
 * composed; the upload is billed "like generating a song" of that length.
 * No reply says what was spent: an estimate is all there is.
 */
export const creditsPerMinute = 900

export type CreditEstimate = { readonly upload: number; readonly compose: number; readonly total: number }

export const estimateRenderCredits = (totalMs: number): CreditEstimate => {
  const each = Math.ceil(((totalMs / 60_000) * creditsPerMinute) / 10) * 10
  return { upload: each, compose: each, total: each * 2 }
}

// --- one level down: joints ----------------------------------------------------------------------------

type Joint = { readonly atMs: number; readonly before: SongPart; readonly after: SongPart }

const jointsOf = (parts: readonly SongPart[]): readonly Joint[] => {
  const ends = parts.reduce<readonly number[]>((sums, { seconds }) => [...sums, (sums.at(-1) ?? 0) + seconds], [])
  return parts.slice(1).map((after, index) => ({
    atMs: Math.round((ends[index] ?? 0) * 1000),
    before: parts[index] ?? after,
    after,
  }))
}

type ChooseJointsInput = { readonly joints: readonly Joint[]; readonly totalMs: number }

type ChosenJoints = { readonly bridged: readonly Joint[]; readonly left: readonly LeftJoint[] }

// Where the music changes most a transition is worth most: those joints choose first, the earlier before the later.
const chooseJoints = ({ joints, totalMs }: ChooseJointsInput): ChosenJoints => {
  const byWorth = [...joints].sort((a, b) => contrastOf(b) - contrastOf(a) || a.atMs - b.atMs)
  const chosen = byWorth.reduce<ChosenJoints>(
    ({ bridged, left }, joint) => {
      const reason = reasonToLeave({ joint, bridged, totalMs })
      return reason === undefined
        ? { bridged: [...bridged, joint], left }
        : { bridged, left: [...left, { atMs: joint.atMs, before: joint.before.name, after: joint.after.name, reason }] }
    },
    { bridged: [], left: [] },
  )
  return { bridged: inOrder(chosen.bridged), left: inOrder(chosen.left) }
}

const inOrder = <T extends { readonly atMs: number }>(joints: readonly T[]): readonly T[] =>
  [...joints].sort((a, b) => a.atMs - b.atMs)

type ReasonToLeaveInput = { readonly joint: Joint; readonly bridged: readonly Joint[]; readonly totalMs: number }

const reasonToLeave = ({ joint, bridged, totalMs }: ReasonToLeaveInput): LeftJointReason | undefined => {
  const { transitionMs, keptMinMs } = renderLimits
  const { startMs, endMs } = windowAround(joint)
  // Something of the mix is kept on both sides: the model continues it, and returns to it.
  const insideSong = startMs >= keptMinMs && totalMs - endMs >= keptMinMs
  const clearOfOthers = bridged.every((other) => Math.abs(other.atMs - joint.atMs) >= transitionMs + keptMinMs)
  if (!insideSong || !clearOfOthers) return 'no_room'
  return bridged.length >= maxTransitions ? 'over_limit' : undefined
}

/** A transition straddles its joint: half of it replaces the end of a part, half the start of the next. */
const windowAround = ({ atMs }: Joint): { readonly startMs: number; readonly endMs: number } => {
  const startMs = atMs - renderLimits.transitionMs / 2
  return { startMs, endMs: startMs + renderLimits.transitionMs }
}

/** How much changes across a joint: tempo, key, genre. */
const contrastOf = ({ before, after }: Joint): number =>
  [before.bpm !== after.bpm, !sameKey({ a: before.key, b: after.key }), before.genre !== after.genre].filter(Boolean).length

const sameKey = ({ a, b }: { readonly a: KeyState; readonly b: KeyState }): boolean =>
  a.type === 'declared' && b.type === 'declared' ? shareNotes({ a: a.key, b: b.key }) : a.type === b.type

// --- one level down: chunks ------------------------------------------------------------------------------

type ChunksAroundInput = { readonly bridged: readonly Joint[]; readonly totalMs: number }

// The mix up to each transition, the transition, and at last the mix to the end.
const chunksAround = ({ bridged, totalMs }: ChunksAroundInput): readonly RenderChunk[] => {
  const windows = bridged.map((joint) => ({ joint, ...windowAround(joint) }))
  const upToEach = windows.flatMap(({ joint, startMs, endMs }, index): readonly RenderChunk[] => [
    { type: 'kept', startMs: windows[index - 1]?.endMs ?? 0, endMs: startMs },
    { type: 'transition', startMs, endMs, ...wordsFor(joint) },
  ])
  return [...upToEach, { type: 'kept', startMs: windows.at(-1)?.endMs ?? 0, endMs: totalMs }]
}

type TransitionWords = Pick<Extract<RenderChunk, { readonly type: 'transition' }>, 'text' | 'styles' | 'avoid'>

const avoided = ['vocals', 'silence', 'abrupt cut'] as const

/**
 * What the model is asked for across a joint. The text field holds lyrics:
 * only a section tag and a direction in braces go in, so nothing is sung.
 * Genre, tempo and key are styles, and those of the part it leads into.
 */
const wordsFor = ({ before, after }: Joint): TransitionWords => ({
  text: `[Transition from ${tagWord(before.name)} to ${tagWord(after.name)}]\n{instrumental break, drum fill}`,
  styles: [
    'smooth transition',
    'drum fill',
    'instrumental',
    ...genreStyles({ before, after }),
    ...tempoStyles({ before, after }),
    ...keyStyles({ before, after }),
  ],
  avoid: avoided,
})

type Sides = { readonly before: SongPart; readonly after: SongPart }

const genreStyles = ({ before, after }: Sides): readonly string[] => unique([before.genre, after.genre].filter(isKnown))

const tempoStyles = ({ before, after }: Sides): readonly string[] =>
  before.bpm === after.bpm
    ? [`${bpmWord(after.bpm)} bpm`]
    : [`from ${bpmWord(before.bpm)} bpm to ${bpmWord(after.bpm)} bpm`]

const keyStyles = ({ before, after }: Sides): readonly string[] => {
  if (after.key.type === 'unknown') return before.key.type === 'unknown' ? [] : [`key of ${keySpokenName(before.key.key)}`]
  const into = `key of ${keySpokenName(after.key.key)}`
  return before.key.type === 'declared' && !shareNotes({ a: before.key.key, b: after.key.key })
    ? [`modulation from ${keySpokenName(before.key.key)} to ${keySpokenName(after.key.key)}`, into]
    : [into]
}

const bpmWord = (bpm: number): string => String(Math.round(bpm * 10) / 10)

// A name is the user's: inside a tag it keeps its letters and figures only.
const tagWord = (name: string): string => {
  const plain = name.replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim().slice(0, 40)
  return plain === '' ? 'section' : plain
}

// --- one level down: the genre of a section -------------------------------------------------------------

type GenresInInput = { readonly section: Pick<Section, 'cells'>; readonly grid: Grid; readonly library: readonly Fragment[] }

/** The declared genre of every loop of the section, nested grids included. */
const genresIn = ({ section, grid, library }: GenresInInput): readonly Genre[] =>
  grid.tracks.flatMap(({ id }): readonly Genre[] => {
    const cell = cellAt({ section, trackId: id })
    if (cell.type === 'loop') {
      const fragment = library.find((each) => each.id === cell.fragmentId)
      return [fragment === undefined ? undefined : valueOf(fragment.metadata.genre)].filter(isKnown)
    }
    return cell.type === 'section'
      ? cell.grid.sections.flatMap((nested) => genresIn({ section: nested, grid: cell.grid, library }))
      : []
  })

/** The first to reach the highest count. */
const mostCommon = (values: readonly string[]): string | undefined =>
  values.reduce<{ readonly value: string | undefined; readonly count: number }>(
    (best, value) => {
      const count = values.filter((each) => each === value).length
      return count > best.count ? { value, count } : best
    },
    { value: undefined, count: 0 },
  ).value

const isKnown = (value: string | undefined): value is string => value !== undefined

const unique = (values: readonly string[]): readonly string[] => [...new Set(values)]
