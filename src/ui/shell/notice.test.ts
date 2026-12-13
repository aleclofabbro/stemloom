import { describe, expect, it } from 'vitest'
import { noNotice, noticeLifetime } from './notice.ts'

describe('noticeLifetime', () => {
  it('lets good news leave by itself, later when there is more to read', () => {
    const short = noticeLifetime({ type: 'info', text: 'Project exported.' })
    const long = noticeLifetime({ type: 'info', text: 'Imported 3 files. Skipped: notes.txt (not an audio file).' })
    expect(short).toBeGreaterThanOrEqual(3000)
    expect(long).toBeGreaterThan(short ?? 0)
  })

  it('never keeps a notice longer than twelve seconds', () => {
    expect(noticeLifetime({ type: 'info', text: 'x'.repeat(2000) })).toBe(12000)
  })

  it('keeps a problem until it is dismissed', () => {
    expect(noticeLifetime({ type: 'error', text: 'Bars go from 1 to 256.' })).toBeUndefined()
    expect(noticeLifetime(noNotice)).toBeUndefined()
  })

  it('gives a notice with a way back time to be reached for', () => {
    const undo = { label: 'Undo', run: () => undefined }
    expect(noticeLifetime({ type: 'info', text: 'Removed Bass.', action: undo })).toBe(9000)
  })

  it('lets a question wait for its answer', () => {
    const yes = { label: 'Replace', run: () => undefined }
    expect(noticeLifetime({ type: 'question', text: 'Replace this project?', yes, no: 'Keep it' })).toBeUndefined()
  })
})
