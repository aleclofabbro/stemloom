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
  const sameSection = entryOf({ timeline: now, sectionId: was.entry.sectionId })
  const sameBars = after.find(({ sectionId }) => sectionId === was.entry.sectionId)?.bars ?? 0
  if (sameSection !== undefined && barsIn < sameBars)
    return { type: 'at', seconds: sameSection.startSeconds + (barsIn / sameBars) * sameSection.seconds }
  return startOfNext({ before, after: now, sectionId: was.entry.sectionId })
}

// --- one level down ----------------------------------------------------------------------

const ended: PlayPosition = { type: 'ended' }

type EntryAtInput = { readonly plan: GridPlan; readonly seconds: number }

type PlayingEntry = { readonly entry: TimelineEntry; readonly bars: number }

const entryAt = ({ plan, seconds }: EntryAtInput): PlayingEntry | undefined => {
  const timeline = timelineOf(plan)
  const index = timeline.findIndex(({ startSeconds, seconds: length }) => seconds < startSeconds + length)
  const entry = timeline[index]
  const section = plan[index]
  return entry === undefined || section === undefined ? undefined : { entry, bars: section.bars }
}

type EntryOfInput = { readonly timeline: readonly TimelineEntry[]; readonly sectionId: SectionId }

const entryOf = ({ timeline, sectionId }: EntryOfInput): TimelineEntry | undefined =>
  timeline.find((entry) => entry.sectionId === sectionId)

type StartOfNextInput = {
  readonly before: GridPlan
  readonly after: readonly TimelineEntry[]
  readonly sectionId: SectionId
}

// The first section that came after it and is still there; in the new order
// when the section is still there too.
const startOfNext = ({ before, after, sectionId }: StartOfNextInput): PlayPosition => {
  const stillThere = after.findIndex((entry) => entry.sectionId === sectionId)
  const next =
    stillThere >= 0
      ? after[stillThere + 1]
      : before
          .slice(before.findIndex((section) => section.sectionId === sectionId) + 1)
          .map((section) => entryOf({ timeline: after, sectionId: section.sectionId }))
          .find((entry) => entry !== undefined)
  return next === undefined ? ended : { type: 'at', seconds: next.startSeconds }
}
