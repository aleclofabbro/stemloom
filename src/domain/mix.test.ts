import { describe, expect, it } from 'vitest'
import { audibleTrackIds, openMix, toggleMute, toggleSolo } from './mix.ts'

const trackIds = ['drums', 'bass', 'keys']

describe('audibleTrackIds', () => {
  it('plays every track of an open mix', () => {
    expect(audibleTrackIds({ trackIds, mix: openMix })).toEqual(trackIds)
  })

  it('silences muted tracks', () => {
    expect(audibleTrackIds({ trackIds, mix: toggleMute({ mix: openMix, trackId: 'bass' }) })).toEqual(['drums', 'keys'])
  })

  it('plays soloed tracks alone, unless muted', () => {
    const solo = toggleSolo({ mix: toggleSolo({ mix: openMix, trackId: 'bass' }), trackId: 'keys' })
    expect(audibleTrackIds({ trackIds, mix: solo })).toEqual(['bass', 'keys'])
    expect(audibleTrackIds({ trackIds, mix: toggleMute({ mix: solo, trackId: 'keys' }) })).toEqual(['bass'])
  })

  it('ignores a solo on a track of another grid', () => {
    expect(audibleTrackIds({ trackIds, mix: toggleSolo({ mix: openMix, trackId: 'elsewhere' }) })).toEqual(trackIds)
  })

  it('toggles back', () => {
    const muted = toggleMute({ mix: openMix, trackId: 'bass' })
    expect(toggleMute({ mix: muted, trackId: 'bass' })).toEqual(openMix)
    expect(toggleSolo({ mix: toggleSolo({ mix: openMix, trackId: 'bass' }), trackId: 'bass' })).toEqual(openMix)
  })
})
