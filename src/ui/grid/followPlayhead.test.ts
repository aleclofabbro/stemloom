import { describe, expect, it } from 'vitest'
import { pageTurnFor } from './followPlayhead.ts'

const view = { left: 200, right: 1000 }

describe('pageTurnFor', () => {
  it('leaves the grid alone while the playhead is in view', () => {
    expect(pageTurnFor({ line: 200, view })).toBeUndefined()
    expect(pageTurnFor({ line: 600, view })).toBeUndefined()
  })

  it('turns the page a little before the playhead reaches the right edge', () => {
    expect(pageTurnFor({ line: 920, view })).toBe(920 - 224)
  })

  it('comes back when the playhead starts again to the left of the view, under the track column', () => {
    expect(pageTurnFor({ line: 40, view })).toBe(40 - 224)
  })

  it('lands the playhead no further than a quarter into a narrow view', () => {
    expect(pageTurnFor({ line: 300, view: { left: 100, right: 180 } })).toBe(300 - 120)
  })

  it('does nothing when there is no room for sections', () => {
    expect(pageTurnFor({ line: 300, view: { left: 100, right: 100 } })).toBeUndefined()
  })
})
