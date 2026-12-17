// Tags written byte by byte, for tests: an ACID chunk, an ID3v2 tag, and a WAV
// carrying chunks after its samples (where the length of a WAV written by
// encodeWav still reads back).

export type AcidInput = {
  readonly bpm: number
  readonly beats: number
  readonly numerator: number
  readonly denominator: number
  readonly flags?: number
  readonly rootNote?: number
}

export type RiffChunk = { readonly id: string; readonly body: Uint8Array }

export const acidChunk = ({ bpm, beats, numerator, denominator, flags = 0, rootNote = 60 }: AcidInput): RiffChunk => {
  const view = new DataView(new ArrayBuffer(24))
  view.setUint32(0, flags, true)
  view.setUint16(4, rootNote, true)
  view.setUint32(12, beats, true)
  view.setUint16(16, denominator, true)
  view.setUint16(18, numerator, true)
  view.setFloat32(20, bpm, true)
  return { id: 'acid', body: new Uint8Array(view.buffer) }
}

export type WithChunksInput = { readonly wav: Uint8Array; readonly chunks: readonly RiffChunk[] }

/** The WAV with the chunks after it, each padded to an even length; the RIFF size counts them. */
export const withChunks = ({ wav, chunks }: WithChunksInput): Uint8Array => {
  const parts = chunks.map(({ id, body }) => {
    const bytes = new Uint8Array(8 + body.length + (body.length % 2))
    bytes.set(ascii(id), 0)
    new DataView(bytes.buffer).setUint32(4, body.length, true)
    bytes.set(body, 8)
    return bytes
  })
  const all = concat([wav, ...parts])
  new DataView(all.buffer).setUint32(4, all.length - 8, true)
  return all
}

export type Id3Input = {
  readonly version: 2 | 3 | 4
  /** Text frames by their four-letter id; v2.2 gets the three-letter ones. */
  readonly frames: Readonly<Record<string, string>>
  readonly encoding?: 'latin1' | 'utf-16'
}

const shortIds: Readonly<Record<string, string>> = { TBPM: 'TBP', TKEY: 'TKE', TCON: 'TCO', TIT2: 'TT2' }

export const id3Tag = ({ version, frames, encoding = 'latin1' }: Id3Input): Uint8Array => {
  const body = concat(
    Object.entries(frames).map(([id, text]) => {
      const content = concat([Uint8Array.of(encoding === 'latin1' ? 0 : 1), encoded({ text, encoding })])
      const header =
        version === 2
          ? concat([ascii(shortIds[id] ?? id), Uint8Array.of(0, 0, content.length)])
          : concat([ascii(id), version === 4 ? syncSafe(content.length) : bigEndian(content.length), Uint8Array.of(0, 0)])
      return concat([header, content])
    }),
  )
  // Some padding after the frames, as taggers leave.
  const padded = concat([body, new Uint8Array(16)])
  return concat([ascii('ID3'), Uint8Array.of(version, 0, 0), syncSafe(padded.length), padded])
}

const encoded = ({ text, encoding }: { readonly text: string; readonly encoding: 'latin1' | 'utf-16' }): Uint8Array =>
  encoding === 'latin1'
    ? ascii(text)
    : Uint8Array.from([0xff, 0xfe, ...codeUnitsOf(text).flatMap((unit) => [unit & 0xff, unit >> 8])])

const ascii = (text: string): Uint8Array => Uint8Array.from(codeUnitsOf(text))

const codeUnitsOf = (text: string): readonly number[] => Array.from({ length: text.length }, (_, index) => text.charCodeAt(index))

const syncSafe = (size: number): Uint8Array => Uint8Array.of((size >> 21) & 0x7f, (size >> 14) & 0x7f, (size >> 7) & 0x7f, size & 0x7f)

const bigEndian = (size: number): Uint8Array => Uint8Array.of((size >>> 24) & 0xff, (size >> 16) & 0xff, (size >> 8) & 0xff, size & 0xff)

const concat = (parts: readonly Uint8Array[]): Uint8Array => {
  const all = new Uint8Array(parts.reduce((length, part) => length + part.length, 0))
  parts.reduce((at, part) => {
    all.set(part, at)
    return at + part.length
  }, 0)
  return all
}
