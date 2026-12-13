import { describe, expect, it } from 'vitest'
import { createTransport, type TransportScope } from './transport.ts'

const recorder = () => {
  const events: string[] = []
  return { events, stopOf: (name: string) => () => events.push(`stop ${name}`) }
}

describe('createTransport', () => {
  it('stops what plays when something else starts', () => {
    const transport = createTransport()
    const { events, stopOf } = recorder()
    transport.begin({ scope: { type: 'clip', fragmentId: 'a' }, stop: stopOf('clip') })
    transport.begin({ scope: { type: 'song' }, stop: stopOf('song') })
    expect(events).toEqual(['stop clip'])
  })

  it('stops what plays on the space bar, then plays the last scope used again', () => {
    const transport = createTransport()
    const started: TransportScope[] = []
    transport.offerStart({ kind: 'grid', start: (scope) => started.push(scope) })
    const release = transport.begin({
      scope: { type: 'section', sectionId: 's' },
      stop: () => {
        release()
      },
    })
    transport.toggle()
    transport.toggle()
    expect(started).toEqual([{ type: 'section', sectionId: 's' }])
  })

  it('ignores the release of a player that was already replaced', () => {
    const transport = createTransport()
    const { events, stopOf } = recorder()
    const releaseClip = transport.begin({ scope: { type: 'clip', fragmentId: 'a' }, stop: () => undefined })
    transport.begin({ scope: { type: 'song' }, stop: stopOf('song') })
    releaseClip()
    transport.toggle()
    expect(events).toEqual(['stop song'])
  })
})
