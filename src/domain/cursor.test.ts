import { describe, expect, it } from 'vitest'
import { placeAcrossPasses, placeAt, placeInColumn, secondsOfPlace } from './cursor.ts'
import { sectionsInScope, timelineOf, type GridPlan, type SectionPlan } from './renderPlan.ts'

const section = (sectionId: string, seconds: number, repeat = 1): SectionPlan => ({
  sectionId,
  name: sectionId,
  bars: 4,
  seconds,
  repeat,
  tracks: [],
})

// Intro 8 s; verse 16 s, twice; outro 8 s: 48 s in all.
const song: GridPlan = [section('intro', 8), section('verse', 16, 2), section('outro', 8)]
const timeline = timelineOf(song)

describe('secondsOfPlace', () => {
  it('finds a place in the song', () => {
    expect(secondsOfPlace({ timeline, place: { sectionId: 'intro', pass: 0, fraction: 0.5 } })).toEqual({ type: 'at', seconds: 4 })
    expect(secondsOfPlace({ timeline, place: { sectionId: 'outro', pass: 0, fraction: 0.25 } })).toEqual({ type: 'at', seconds: 42 })
  })

  it('finds each pass of a repeated section', () => {
    expect(secondsOfPlace({ timeline, place: { sectionId: 'verse', pass: 0, fraction: 0.5 } })).toEqual({ type: 'at', seconds: 16 })
    expect(secondsOfPlace({ timeline, place: { sectionId: 'verse', pass: 1, fraction: 0.5 } })).toEqual({ type: 'at', seconds: 32 })
  })

  it('takes the last pass when the section has fewer passes now', () => {
    expect(secondsOfPlace({ timeline, place: { sectionId: 'verse', pass: 5, fraction: 0 } })).toEqual({ type: 'at', seconds: 24 })
  })

  it('finds a place in a section played on its own, whatever pass it was', () => {
    const alone = timelineOf(sectionsInScope({ plan: song, scope: { type: 'section', sectionId: 'verse' } }))
    expect(secondsOfPlace({ timeline: alone, place: { sectionId: 'verse', pass: 1, fraction: 0.25 } })).toEqual({ type: 'at', seconds: 4 })
  })

  it('is nowhere when its section is not part of what plays', () => {
    expect(secondsOfPlace({ timeline, place: { sectionId: 'gone', pass: 0, fraction: 0.5 } })).toEqual({ type: 'not_there' })
    const alone = timelineOf(sectionsInScope({ plan: song, scope: { type: 'section', sectionId: 'intro' } }))
    expect(secondsOfPlace({ timeline: alone, place: { sectionId: 'outro', pass: 0, fraction: 0 } })).toEqual({ type: 'not_there' })
  })

  it('keeps a place inside its pass', () => {
    const end = secondsOfPlace({ timeline, place: { sectionId: 'intro', pass: 0, fraction: 1 } })
    expect(end.type === 'at' && end.seconds < 8).toBe(true)
    expect(secondsOfPlace({ timeline, place: { sectionId: 'intro', pass: 0, fraction: -1 } })).toEqual({ type: 'at', seconds: 0 })
  })
})

describe('placeAt', () => {
  it('turns seconds back into the place', () => {
    expect(placeAt({ timeline, seconds: 32 })).toEqual({ sectionId: 'verse', pass: 1, fraction: 0.5 })
    expect(placeAt({ timeline, seconds: 0 })).toEqual({ sectionId: 'intro', pass: 0, fraction: 0 })
  })

  it('is undefined past the end', () => {
    expect(placeAt({ timeline, seconds: 48 })).toBeUndefined()
  })

  it('goes there and back', () => {
    const place = placeAt({ timeline, seconds: 27 })
    expect(place === undefined ? undefined : secondsOfPlace({ timeline, place })).toEqual({ type: 'at', seconds: 27 })
  })
})

describe('placeInColumn', () => {
  it('takes the pass that plays, in the section that plays', () => {
    expect(placeInColumn({ timeline, now: 30, sectionId: 'verse', fraction: 0.25 })).toEqual({ sectionId: 'verse', pass: 1, fraction: 0.25 })
  })

  it('takes the first pass of another section, or when nothing plays', () => {
    expect(placeInColumn({ timeline, now: 2, sectionId: 'verse', fraction: 0.25 })).toEqual({ sectionId: 'verse', pass: 0, fraction: 0.25 })
    expect(placeInColumn({ timeline, now: undefined, sectionId: 'verse', fraction: 0.25 })).toEqual({ sectionId: 'verse', pass: 0, fraction: 0.25 })
  })
})

describe('placeAcrossPasses', () => {
  it('finds the pass and how far into it', () => {
    expect(placeAcrossPasses({ sectionId: 'verse', passes: 2, fraction: 0.75 })).toEqual({ sectionId: 'verse', pass: 1, fraction: 0.5 })
    expect(placeAcrossPasses({ sectionId: 'intro', passes: 1, fraction: 0.5 })).toEqual({ sectionId: 'intro', pass: 0, fraction: 0.5 })
  })

  it('keeps the very end in the last pass', () => {
    const place = placeAcrossPasses({ sectionId: 'verse', passes: 2, fraction: 1 })
    expect(place.pass).toBe(1)
    expect(place.fraction).toBeLessThan(1)
  })
})
