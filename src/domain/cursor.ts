// The cursor: a place in the grid where play starts, or jumps to. A place is
// a section, which of its passes, and how far across it; the seconds it
// stands for depend on what plays (the whole song, or one section on its
// own), so the place is kept and turned into seconds when needed.

import type { SectionId } from './grid.ts'
import type { TimelineEntry } from './renderPlan.ts'

export type CursorPlace = {
  readonly sectionId: SectionId
  /** Which pass of the section, from 0. */
  readonly pass: number
  /** How far across the pass, from 0 (its start) to 1 (its end). */
  readonly fraction: number
}

/** Where a place falls in what plays: at some seconds, or nowhere, its section not being part of it. */
export type CursorSeconds = { readonly type: 'at'; readonly seconds: number } | { readonly type: 'not_there' }

export type SecondsOfPlaceInput = { readonly timeline: readonly TimelineEntry[]; readonly place: CursorPlace }

/**
 * The seconds of a place in a timeline. A pass the section no longer has is
 * its last one; a section played on its own has a single pass, which every
 * place in it falls in.
 */
export const secondsOfPlace = ({ timeline, place }: SecondsOfPlaceInput): CursorSeconds => {
  const passes = timeline.filter(({ sectionId }) => sectionId === place.sectionId)
  const entry = passes.find(({ pass }) => pass === place.pass) ?? passes.at(-1)
  return entry === undefined ? notThere : { type: 'at', seconds: entry.startSeconds + clampFraction(place.fraction) * entry.seconds }
}

export type PlaceAtInput = { readonly timeline: readonly TimelineEntry[]; readonly seconds: number }

/** The place playing at some seconds of a timeline; undefined past its end. */
export const placeAt = ({ timeline, seconds }: PlaceAtInput): CursorPlace | undefined => {
  const entry = entryAt({ timeline, seconds })
  return entry === undefined
    ? undefined
    : { sectionId: entry.sectionId, pass: entry.pass, fraction: (seconds - entry.startSeconds) / entry.seconds }
}

export type PlaceInColumnInput = {
  readonly timeline: readonly TimelineEntry[]
  /** Seconds played so far; undefined when nothing plays. */
  readonly now: number | undefined
  readonly sectionId: SectionId
  /** How far across the section's column. */
  readonly fraction: number
}

/**
 * A place pressed in a section's column, which stands for any of its passes:
 * the pass that plays, when the section plays; else its first.
 */
export const placeInColumn = ({ timeline, now, sectionId, fraction }: PlaceInColumnInput): CursorPlace => {
  const playing = now === undefined ? undefined : placeAt({ timeline, seconds: now })
  const pass = playing?.sectionId === sectionId ? playing.pass : 0
  return { sectionId, pass, fraction: clampFraction(fraction) }
}

export type PlaceAcrossPassesInput = {
  readonly sectionId: SectionId
  readonly passes: number
  /** How far across all its passes side by side. */
  readonly fraction: number
}

/** A place pressed on a block that draws every pass of a section side by side. */
export const placeAcrossPasses = ({ sectionId, passes, fraction }: PlaceAcrossPassesInput): CursorPlace => {
  const count = Math.max(1, Math.floor(passes))
  const across = clampFraction(fraction) * count
  const pass = Math.min(count - 1, Math.floor(across))
  return { sectionId, pass, fraction: clampFraction(across - pass) }
}

// --- one level down ----------------------------------------------------------------------

const notThere: CursorSeconds = { type: 'not_there' }

// A place is inside its pass: its very end is the start of what follows.
const clampFraction = (fraction: number): number => (Number.isFinite(fraction) ? Math.min(Math.max(fraction, 0), lastFraction) : 0)

const lastFraction = 1 - 1e-9

const entryAt = ({ timeline, seconds }: PlaceAtInput): TimelineEntry | undefined =>
  timeline.find(({ startSeconds, seconds: length }) => seconds >= startSeconds && seconds < startSeconds + length)
