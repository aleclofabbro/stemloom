import { describe, expect, it } from 'vitest'
import { boundaryOf, readParts } from './multipart.ts'

const bytesOf = (text: string) => new TextEncoder().encode(text)

describe('boundaryOf', () => {
  it('reads the boundary of a multipart type, quoted or not', () => {
    expect(boundaryOf('multipart/mixed; boundary=----boundary51f2')).toBe('----boundary51f2')
    expect(boundaryOf('multipart/form-data; boundary="a b"; charset=utf-8')).toBe('a b')
  })

  it('reads none from another type, or from none', () => {
    expect(boundaryOf('audio/mpeg')).toBeUndefined()
    expect(boundaryOf('multipart/mixed')).toBeUndefined()
    expect(boundaryOf(null)).toBeUndefined()
  })
})

describe('readParts', () => {
  it('splits a body into its parts, headers and bytes, the line ends around delimiters left out', () => {
    const binary = Uint8Array.of(0xff, 0xfb, 0x0d, 0x0a, 0x2d, 0x2d, 0x00)
    const body = Uint8Array.from([
      ...bytesOf('preamble\r\n--xyz\r\nContent-Type: application/json\r\n\r\n{"a":1}\r\n'),
      ...bytesOf('--xyz\r\nContent-Type: audio/mpeg\r\nContent-Disposition: attachment\r\n\r\n'),
      ...binary,
      ...bytesOf('\r\n--xyz--\r\nepilogue'),
    ])
    const parts = readParts({ body, boundary: 'xyz' })
    expect(parts.map(({ headers }) => headers)).toEqual([
      { 'content-type': 'application/json' },
      { 'content-type': 'audio/mpeg', 'content-disposition': 'attachment' },
    ])
    expect(new TextDecoder().decode(parts[0]?.body)).toBe('{"a":1}')
    // The audio keeps its bytes, CR LF and dashes inside it included.
    expect(parts[1]?.body).toEqual(binary)
  })

  it('reads no parts from a body without the delimiter', () => {
    expect(readParts({ body: bytesOf('{"a":1}'), boundary: 'xyz' })).toEqual([])
  })
})
