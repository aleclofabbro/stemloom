// Reading the tags written inside an audio file: the ACID chunk of a WAV and
// the ID3v2 frames of an MP3 (or of a WAV's "id3 " chunk). Only the bytes are
// read, nothing is decoded; a damaged or unknown tag reads as no tag.
//
// ACID chunk ("acid", 24 bytes, little-endian), as Acidizer writes it:
//   0 flags u32 (1 one-shot, 2 root note set, 4 stretch, 8 disk-based)
//   4 root note u16 (MIDI) · 6 u16 · 8 f32 · 12 beats u32
//   16 meter denominator u16 · 18 meter numerator u16 · 20 tempo f32
// The root note says no mode (A could be A major or A minor): it is not a key, and is not read.
//
// ID3v2.2–2.4: TBPM (tempo), TKEY (key: "Am", "F#", "o" for off-key), TCON (genre).

import type { Meter, MeterUnit } from '../../domain/bars.ts'
import { noFileTags, type FileTags } from '../../domain/fileTags.ts'
import type { AudioData } from '../../domain/generation.ts'
import { readKey, type MusicalKey } from '../../domain/key.ts'

/** The tags of an MP3 or a WAV; none for a file that carries none, or that cannot be read. */
export const readFileTags = ({ format, bytes }: AudioData): FileTags =>
  format === 'wav' ? wavTags(bytes) : (id3Tags(bytes) ?? noFileTags)

// --- WAV: the RIFF chunks ------------------------------------------------------------

const wavTags = (bytes: Uint8Array): FileTags => {
  if (bytes.length < 12 || textAt({ bytes, at: 0, length: 4 }) !== 'RIFF' || textAt({ bytes, at: 8, length: 4 }) !== 'WAVE')
    return noFileTags
  const chunks = riffChunks(bytes)
  const acid = chunks.find(({ id }) => id === 'acid')
  const id3 = chunks.find(({ id }) => id === 'id3 ' || id === 'ID3 ')
  // The ACID chunk is the tempo a loop was cut to: it comes before an ID3 tempo, if both are there.
  return { ...(id3 === undefined ? {} : id3Tags(id3.body)), ...(acid === undefined ? {} : acidTags(acid.body)) }
}

type Chunk = { readonly id: string; readonly body: Uint8Array }

const riffChunks = (bytes: Uint8Array): readonly Chunk[] => {
  const view = viewOf(bytes)
  const chunks: Chunk[] = []
  let at = 12
  while (at + 8 <= bytes.length) {
    const size = view.getUint32(at + 4, true)
    chunks.push({ id: textAt({ bytes, at, length: 4 }), body: bytes.subarray(at + 8, Math.min(at + 8 + size, bytes.length)) })
    // Chunks are padded to an even length.
    at += 8 + size + (size % 2)
  }
  return chunks
}

const acidBytes = 24

const acidFlags = { oneShot: 0x01 } as const

const acidTags = (body: Uint8Array): FileTags => {
  if (body.length < acidBytes) return noFileTags
  const view = viewOf(body)
  // A one-shot has no tempo to keep, whatever the chunk says.
  if ((view.getUint32(0, true) & acidFlags.oneShot) !== 0) return noFileTags
  const beats = view.getUint32(12, true)
  const meter = meterOf({ beats: view.getUint16(18, true), unit: view.getUint16(16, true) })
  const bpm = view.getFloat32(20, true)
  const bars = meter === undefined || beats === 0 ? undefined : beats / meter.beats
  return {
    ...(Number.isFinite(bpm) && bpm > 0 ? { bpm: Math.round(bpm * 1000) / 1000 } : {}),
    ...(meter === undefined ? {} : { meter }),
    ...(bars !== undefined && Number.isInteger(bars) ? { bars } : {}),
  }
}

const meterUnits: readonly number[] = [2, 4, 8, 16]

const meterOf = ({ beats, unit }: { readonly beats: number; readonly unit: number }): Meter | undefined =>
  beats >= 1 && beats <= 16 && meterUnits.includes(unit) ? { beats, unit: unit as MeterUnit } : undefined

// --- ID3v2 ------------------------------------------------------------------------------

const id3HeaderBytes = 10

const id3Flags = { unsynchronised: 0x80, extendedHeader: 0x40 } as const

/** The tags of an ID3v2 tag at the start of the bytes; undefined when there is none. */
const id3Tags = (bytes: Uint8Array): FileTags | undefined => {
  if (bytes.length < id3HeaderBytes || textAt({ bytes, at: 0, length: 3 }) !== 'ID3') return undefined
  const version = bytes[3] ?? 0
  const flags = bytes[5] ?? 0
  // Unsynchronised tags are rare and need undoing byte by byte: left unread.
  if (version < 2 || version > 4 || (flags & id3Flags.unsynchronised) !== 0) return undefined
  const end = Math.min(id3HeaderBytes + syncSafe({ bytes, at: 6 }), bytes.length)
  const start = id3HeaderBytes + ((flags & id3Flags.extendedHeader) !== 0 ? extendedHeaderBytes({ bytes, version }) : 0)
  const frames = id3Frames({ bytes: bytes.subarray(0, end), at: start, version })
  return tagsOfFrames(frames)
}

// v2.3 counts the extended header without its size field; v2.4 with it, sync-safe.
const extendedHeaderBytes = ({ bytes, version }: { readonly bytes: Uint8Array; readonly version: number }): number =>
  version === 4 ? syncSafe({ bytes, at: id3HeaderBytes }) : 4 + viewOf(bytes).getUint32(id3HeaderBytes)

type Frame = { readonly id: string; readonly text: string }

type FramesInput = { readonly bytes: Uint8Array; readonly at: number; readonly version: number }

const id3Frames = ({ bytes, at: start, version }: FramesInput): readonly Frame[] => {
  const view = viewOf(bytes)
  const idLength = version === 2 ? 3 : 4
  const headerLength = version === 2 ? 6 : 10
  const frames: Frame[] = []
  let at = start
  while (at + headerLength <= bytes.length) {
    const id = textAt({ bytes, at, length: idLength })
    // Padding, or the end of the frames.
    if (!/^[A-Z0-9]+$/.test(id)) break
    const size =
      version === 2
        ? ((bytes[at + 3] ?? 0) << 16) | ((bytes[at + 4] ?? 0) << 8) | (bytes[at + 5] ?? 0)
        : version === 4
          ? syncSafe({ bytes, at: at + 4 })
          : view.getUint32(at + 4)
    const body = bytes.subarray(at + headerLength, at + headerLength + size)
    // Compressed or encrypted frames (format flags of v2.3 and v2.4) are not read.
    const encoded = version !== 2 && ((bytes[at + 9] ?? 0) & (version === 4 ? 0x0c : 0xc0)) !== 0
    if (id.startsWith('T') && !encoded) frames.push({ id: frameNames[id] ?? id, text: textFrame(body) })
    at += headerLength + size
  }
  return frames
}

// The three-letter frames of v2.2, by their v2.3 names.
const frameNames: Readonly<Record<string, string>> = { TBP: 'TBPM', TKE: 'TKEY', TCO: 'TCON' }

const tagsOfFrames = (frames: readonly Frame[]): FileTags => {
  const textOf = (id: string): string | undefined => frames.find((frame) => frame.id === id)?.text
  const bpm = Number(textOf('TBPM')?.trim() ?? '')
  const key = keyOfTkey(textOf('TKEY') ?? '')
  const genre = genreOfTcon(textOf('TCON') ?? '')
  return {
    ...(Number.isFinite(bpm) && bpm > 0 ? { bpm } : {}),
    ...(key === undefined ? {} : { key }),
    ...(genre === undefined ? {} : { genre }),
  }
}

// TKEY is a note, then "m" for minor: "A", "Abm", "F#". Longer forms ("A minor") are read as names are.
const keyOfTkey = (text: string): MusicalKey | undefined => {
  const trimmed = text.trim()
  const short = /^([A-G][#b]?)(m?)$/.exec(trimmed)
  if (short === null) return readKey(trimmed)
  return readKey(`${short[1] ?? ''}${short[2] === 'm' ? 'm' : 'maj'}`)
}

// TCON may refer to the ID3v1 genres by number, "(17)" or "17": only the words are kept.
const genreOfTcon = (text: string): string | undefined => {
  const words = text.replace(/\(\d+\)/g, ' ').replace(/^\s*\d+\s*$/, '').trim()
  return words === '' ? undefined : words
}

const textEncodings = ['latin1', 'utf-16', 'utf-16be', 'utf-8'] as const

// An encoding byte, then the text; v2.4 separates several values with a null: the first is kept.
const textFrame = (body: Uint8Array): string => {
  const encoding = textEncodings[body[0] ?? 0] ?? 'latin1'
  const text = new TextDecoder(encoding).decode(body.subarray(1))
  return text.split('\u0000')[0] ?? ''
}

// --- bytes ---------------------------------------------------------------------------------

type BytesAt = { readonly bytes: Uint8Array; readonly at: number }

// Four bytes of seven bits each: the sizes of ID3v2.
const syncSafe = ({ bytes, at }: BytesAt): number =>
  [0, 1, 2, 3].reduce((size, index) => size * 128 + ((bytes[at + index] ?? 0) & 0x7f), 0)

const textAt = ({ bytes, at, length }: BytesAt & { readonly length: number }): string =>
  String.fromCharCode(...bytes.subarray(at, at + length))

const viewOf = (bytes: Uint8Array): DataView => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
