import { describe, expect, it } from 'vitest'
import { dismissTip, forgetTips, offerTip, readingMs, tipAfterEdit, tipAfterListening, tipIds, tipText, tipsFrom } from './tips.ts'

describe('tips', () => {
  it('shows a tip at its moment, and counts it as seen at once', () => {
    const tips = offerTip({ tips: tipsFrom([]), id: 'song', now: 0 })
    expect(tips.showing).toEqual({ id: 'song', since: 0 })
    expect(tips.seen).toEqual(['song'])
  })

  it('never offers a seen tip again', () => {
    const tips = offerTip({ tips: tipsFrom(['song']), id: 'song', now: 0 })
    expect(tips.showing).toBeUndefined()
    expect(tips.waiting).toEqual([])
  })

  it('keeps a tip waiting while another is being read, without marking it seen', () => {
    const first = offerTip({ tips: tipsFrom([]), id: 'song', now: 0 })
    const second = offerTip({ tips: first, id: 'nested', now: 100 })
    expect(second.showing?.id).toBe('song')
    expect(second.waiting).toEqual(['nested'])
    expect(second.seen).toEqual(['song'])
    expect(offerTip({ tips: second, id: 'nested', now: 200 }).waiting).toEqual(['nested'])
  })

  it('shows the one waiting when the one in view is dismissed', () => {
    const waiting = offerTip({ tips: offerTip({ tips: tipsFrom([]), id: 'song', now: 0 }), id: 'nested', now: 100 })
    const next = dismissTip({ tips: waiting, now: 500 })
    expect(next.showing).toEqual({ id: 'nested', since: 500 })
    expect(dismissTip({ tips: next, now: 600 }).showing).toBeUndefined()
  })

  it('lets the next moment take the place of a tip that has been read', () => {
    const first = offerTip({ tips: tipsFrom([]), id: 'song', now: 0 })
    const later = offerTip({ tips: first, id: 'space', now: readingMs })
    expect(later.showing?.id).toBe('space')
    expect(later.seen).toEqual(['song', 'space'])
  })

  it('passes the turn to the one waiting first, even at the moment of a seen tip', () => {
    const waiting = offerTip({ tips: offerTip({ tips: tipsFrom([]), id: 'song', now: 0 }), id: 'nested', now: 1 })
    expect(offerTip({ tips: waiting, id: 'song', now: readingMs }).showing?.id).toBe('nested')
  })

  it('forgets what was seen when asked to show the tips again', () => {
    expect(forgetTips()).toEqual(tipsFrom([]))
  })

  it('says each tip in one sentence', () => {
    tipIds.forEach((id) => {
      const text = tipText({ id, undoKeys: 'ctrl' })
      expect(text.endsWith('.')).toBe(true)
      expect(text.slice(0, -1)).not.toMatch(/[.!] /)
    })
  })

  it('names the undo keys of the device, or none on a touch screen', () => {
    expect(tipText({ id: 'undo', undoKeys: 'cmd' })).toContain('⌘Z')
    expect(tipText({ id: 'undo', undoKeys: 'none' })).toBe('Every change is a step you can take back: the arrows at the top.')
  })

  it('chooses the tip of a moment', () => {
    expect(tipAfterListening([])).toBe('place')
    expect(tipAfterListening(['place'])).toBe('render')
    expect(tipAfterEdit('duplicate_section')).toBe('repeat')
    expect(tipAfterEdit('set_cell')).toBe('undo')
  })
})
