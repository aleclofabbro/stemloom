// Where a song that is playing goes on from when it changes under it: the same
// bar and beat of the same section, at its new tempo; the next section when
// the bar is gone (fewer bars) or the section is; the end when nothing follows.

import type { SectionId } from './grid.ts'
import { timelineOf, type GridPlan, type TimelineEntry } from './renderPlan.ts'

export type PlayPosition = { readonly type: 'at'; readonly seconds: number } | { readonly type: 'ended' }

export type PositionAfterChangeInput = {
  /** The sections that were playing. */
  readonly before: GridPlan
  /** The sections that play from now on. */
  readonly after: GridPlan
  /** How far the song had played, in the timeline of `before`. */
  readonly seconds: number
}

export const positionAfterChange = ({ before, after, seconds }: PositionAfterChangeInput): PlayPosition => {
  const was = entryAt({ plan: before, seconds: Math.max(0, seconds) })
  if (was === undefined) return ended
  const barsIn = ((Math.max(0, seconds) - was.entry.startSeconds) / was.entry.seconds) * was.bars
  const now = timelineOf(after)
  const samePass = passOf({ timeline: now, sectionId: was.entry.sectionId, pass: was.entry.pass })
  const sameBars = after.find(({ sectionId }) => sectionId === was.entry.sectionId)?.bars ?? 0
  if (samePass !== undefined && barsIn < sameBars)
    return { type: 'at', seconds: samePass.startSeconds + (barsIn / sameBars) * samePass.seconds }
  return startOfNext({ before, after: now, was: was.entry })
}

// --- one level down ----------------------------------------------------------------------

const ended: PlayPosition = { type: 'ended' }

type EntryAtInput = { readonly plan: GridPlan; readonly seconds: number }

type PlayingEntry = { readonly entry: TimelineEntry; readonly bars: number }

const entryAt = ({ plan, seconds }: EntryAtInput): PlayingEntry | undefined => {
  const entry = timelineOf(plan).find(({ startSeconds, seconds: length }) => seconds < startSeconds + length)
  const section = plan.find(({ sectionId }) => sectionId === entry?.sectionId)
  return entry === undefined || section === undefined ? undefined : { entry, bars: section.bars }
}

type PassOfInput = { readonly timeline: readonly TimelineEntry[]; readonly sectionId: SectionId; readonly pass: number }

const passOf = ({ timeline, sectionId, pass }: PassOfInput): TimelineEntry | undefined =>
  timeline.find((entry) => entry.sectionId === sectionId && entry.pass === pass)

type StartOfNextInput = {
  readonly before: GridPlan
  readonly after: readonly TimelineEntry[]
  /** The pass that was playing. */
  readonly was: TimelineEntry
}

// What comes after the pass that was playing: its next pass, or the next
// section, in the new order when the section is still there; when it is gone,
// the first section that came after it and is still there.
const startOfNext = ({ before, after, was }: StartOfNextInput): PlayPosition => {
  const reached = after.findLastIndex((entry) => entry.sectionId === was.sectionId && entry.pass <= was.pass)
  const next =
    reached >= 0
      ? after[reached + 1]
      : before
          .slice(before.findIndex((section) => section.sectionId === was.sectionId) + 1)
          .map((section) => after.find((entry) => entry.sectionId === section.sectionId))
          .find((entry) => entry !== undefined)
  return next === undefined ? ended : { type: 'at', seconds: next.startSeconds }
}
