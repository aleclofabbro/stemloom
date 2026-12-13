import { describe, expect, it } from 'vitest'
import { createVideoInvite, videoInviteOf } from './videoInvite.ts'

describe('the invitation to the video', () => {
  it('is still to be offered when the storage has nothing, or something else', () => {
    expect(videoInviteOf(null)).toBe('offered')
    expect(videoInviteOf('true')).toBe('offered')
  })

  it('stays answered once it was', () => {
    const items = new Map<string, string>()
    const invite = createVideoInvite({ getItem: (name) => items.get(name) ?? null, setItem: (name, value) => void items.set(name, value) })
    expect(invite.read()).toBe('offered')
    invite.answer()
    expect(invite.read()).toBe('answered')
  })
})
