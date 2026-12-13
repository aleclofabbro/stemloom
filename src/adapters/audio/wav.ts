// WAV files, 16-bit PCM: written for synthetic audio and for the mix export,
// read back for their length.

export type WavAudio = {
  /** One array of samples per channel, all of the same length. */
  readonly channels: readonly Float32Array[]
  readonly sampleRate: number
}

const headerBytes = 44
const bytesPerSample = 2

export const encodeWav = ({ channels, sampleRate }: WavAudio): Uint8Array => {
  const frames = channels[0]?.length ?? 0
  const frameBytes = channels.length * bytesPerSample
  const view = new DataView(new ArrayBuffer(headerBytes + frames * frameBytes))
  writeHeader({ view, sampleRate, channelCount: channels.length, dataBytes: frames * frameBytes })
  channels.forEach((samples, channel) => {
    writeChannel({ view, samples, offset: headerBytes + channel * bytesPerSample, frameBytes })
  })
  return new Uint8Array(view.buffer)
}

/** Length in seconds of a WAV written by encodeWav; undefined for anything else. */
export const wavDurationSeconds = (bytes: Uint8Array): number | undefined => {
  if (bytes.length < headerBytes || textAt({ bytes, offset: 0 }) !== 'RIFF' || textAt({ bytes, offset: 8 }) !== 'WAVE')
    return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const byteRate = view.getUint32(28, true)
  const dataBytes = view.getUint32(40, true)
  return byteRate === 0 ? undefined : dataBytes / byteRate
}

/** The samples of a WAV written by encodeWav; undefined for anything else. */
export const decodeWav = (bytes: Uint8Array): WavAudio | undefined => {
  if (wavDurationSeconds(bytes) === undefined) return undefined
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const channelCount = view.getUint16(22, true)
  const frameBytes = channelCount * bytesPerSample
  if (view.getUint16(20, true) !== 1 || view.getUint16(34, true) !== 8 * bytesPerSample || channelCount === 0) return undefined
  const frames = Math.floor(Math.min(view.getUint32(40, true), bytes.length - headerBytes) / frameBytes)
  return {
    sampleRate: view.getUint32(24, true),
    channels: Array.from({ length: channelCount }, (_, channel) =>
      Float32Array.from({ length: frames }, (_unused, frame) =>
        fromInt16(view.getInt16(headerBytes + frame * frameBytes + channel * bytesPerSample, true)),
      ),
    ),
  }
}

type HeaderInput = {
  readonly view: DataView
  readonly sampleRate: number
  readonly channelCount: number
  readonly dataBytes: number
}

const writeHeader = ({ view, sampleRate, channelCount, dataBytes }: HeaderInput): void => {
  const frameBytes = channelCount * bytesPerSample
  writeText({ view, offset: 0, text: 'RIFF' })
  view.setUint32(4, 36 + dataBytes, true)
  writeText({ view, offset: 8, text: 'WAVE' })
  writeText({ view, offset: 12, text: 'fmt ' })
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, channelCount, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * frameBytes, true) // byte rate
  view.setUint16(32, frameBytes, true) // block align
  view.setUint16(34, 8 * bytesPerSample, true) // bits per sample
  writeText({ view, offset: 36, text: 'data' })
  view.setUint32(40, dataBytes, true)
}

type ChannelInput = {
  readonly view: DataView
  readonly samples: Float32Array
  /** Where the first sample of this channel goes. */
  readonly offset: number
  readonly frameBytes: number
}

// Channels are interleaved: one sample of each per frame.
const writeChannel = ({ view, samples, offset, frameBytes }: ChannelInput): void => {
  samples.forEach((sample, frame) => {
    view.setInt16(offset + frame * frameBytes, toInt16(sample), true)
  })
}

const writeText = ({ view, offset, text }: { readonly view: DataView; readonly offset: number; readonly text: string }) => {
  Array.from(text).forEach((char, index) => {
    view.setUint8(offset + index, char.charCodeAt(0))
  })
}

const textAt = ({ bytes, offset }: { readonly bytes: Uint8Array; readonly offset: number }): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4))

const toInt16 = (sample: number): number => Math.round(Math.max(-1, Math.min(1, sample)) * 0x7fff)

const fromInt16 = (value: number): number => value / 0x7fff
