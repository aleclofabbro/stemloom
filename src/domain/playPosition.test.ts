import { describe, expect, it } from 'vitest'
import { positionAfterChange } from './playPosition.ts'
import type { GridPlan, SectionPlan } from './renderPlan.ts'

// Sections of 4/4 bars at a tempo: what the position follows.
const section = (sectionId: string, bars: number, bpm: number, repeat = 1): SectionPlan => ({
  sectionId,
  name: sectionId,
  bars,
  seconds: (bars * 4 * 60) / bpm,
  repeat,
  tracks: [],
})

// Intro: 4 bars at 120, 8 s; verse: 8 bars at 120, 16 s; outro: 4 bars at 120, 8 s.
const song: GridPlan = [section('intro', 4, 120), section('verse', 8, 120), section('outro', 4, 120)]

describe('positionAfterChange', () => {
  it('stays where it is when nothing it plays changes', () => {
    expect(positionAfterChange({ before: song, after: song, seconds: 13 })).toEqual({ type: 'at', seconds: 13 })
  })

  it('keeps the bar and beat when the section changes tempo', () => {
    // 5 s into the verse at 120 is bar 2.5; at 60 BPM that bar is 10 s in.
    const slower = [song[0], section('verse', 8, 60), song[2]] as GridPlan
    expect(positionAfterChange({ before: song, after: slower, seconds: 13 })).toEqual({ type: 'at', seconds: 18 })
  })

  it('follows an earlier section that gets longer', () => {
    const longerIntro = [section('intro', 8, 120), song[1], song[2]] as GridPlan
    expect(positionAfterChange({ before: song, after: longerIntro, seconds: 13 })).toEqual({ type: 'at', seconds: 21 })
  })

  it('goes on with the next section when its bar is gone', () => {
    const shorter = [song[0], section('verse', 2, 120), song[2]] as GridPlan
    expect(positionAfterChange({ before: song, after: shorter, seconds: 13 })).toEqual({ type: 'at', seconds: 12 })
  })

  it('goes on with the section that followed the one removed', () => {
    const withoutVerse = [song[0], song[2]] as GridPlan
    expect(positionAfterChange({ before: song, after: withoutVerse, seconds: 13 })).toEqual({ type: 'at', seconds: 8 })
  })

  it('ends when nothing follows', () => {
    expect(positionAfterChange({ before: song, after: [song[0]] as GridPlan, seconds: 30 })).toEqual({ type: 'ended' })
    expect(positionAfterChange({ before: song, after: [], seconds: 1 })).toEqual({ type: 'ended' })
    expect(positionAfterChange({ before: song, after: song, seconds: 40 })).toEqual({ type: 'ended' })
  })

  describe('with a section that repeats', () => {
    // Intro 8 s, then the verse three times (16 s each, from 8, 24 and 40), then the outro at 56.
    const repeated: GridPlan = [section('intro', 4, 120), section('verse', 8, 120, 3), section('outro', 4, 120)]

    it('keeps the pass, the bar and the beat when its tempo changes', () => {
      // 5 s into the second pass is bar 2.5; at 60 BPM a pass lasts 32 s, and the second starts at 40.
      const slower = [repeated[0], section('verse', 8, 60, 3), repeated[2]] as GridPlan
      expect(positionAfterChange({ before: repeated, after: slower, seconds: 29 })).toEqual({ type: 'at', seconds: 50 })
    })

    it('goes on with the next pass when the bar is gone from this one', () => {
      const shorter = [repeated[0], section('verse', 2, 120, 3), repeated[2]] as GridPlan
      expect(positionAfterChange({ before: repeated, after: shorter, seconds: 29 })).toEqual({ type: 'at', seconds: 16 })
    })

    it('goes on with the next section when the pass it was in is no longer played', () => {
      const once = [repeated[0], section('verse', 8, 120), repeated[2]] as GridPlan
      expect(positionAfterChange({ before: repeated, after: once, seconds: 45 })).toEqual({ type: 'at', seconds: 24 })
    })

    it('stays in its pass when the section is told to play more times', () => {
      const more = [repeated[0], section('verse', 8, 120, 5), repeated[2]] as GridPlan
      expect(positionAfterChange({ before: repeated, after: more, seconds: 45 })).toEqual({ type: 'at', seconds: 45 })
    })
  })
})
