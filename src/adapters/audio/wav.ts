// WAV files, 16-bit PCM mono: written for synthetic audio (and later the mix
// export), read back for their length.

export type Samples = { readonly samples: Float32Array; readonly sampleRate: number }

const headerBytes = 44
const bytesPerSample = 2

export const encodeWav = ({ samples, sampleRate }: Samples): Uint8Array => {
  const view = new DataView(new ArrayBuffer(headerBytes + samples.length * bytesPerSample))
  writeHeader({ view, sampleRate, dataBytes: samples.length * bytesPerSample })
  samples.forEach((sample, index) => {
    view.setInt16(headerBytes + index * bytesPerSample, toInt16(sample), true)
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

type HeaderInput = { readonly view: DataView; readonly sampleRate: number; readonly dataBytes: number }

const writeHeader = ({ view, sampleRate, dataBytes }: HeaderInput): void => {
  writeText({ view, offset: 0, text: 'RIFF' })
  view.setUint32(4, 36 + dataBytes, true)
  writeText({ view, offset: 8, text: 'WAVE' })
  writeText({ view, offset: 12, text: 'fmt ' })
  view.setUint32(16, 16, true) // fmt chunk size
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * bytesPerSample, true) // byte rate
  view.setUint16(32, bytesPerSample, true) // block align
  view.setUint16(34, 8 * bytesPerSample, true) // bits per sample
  writeText({ view, offset: 36, text: 'data' })
  view.setUint32(40, dataBytes, true)
}

const writeText = ({ view, offset, text }: { readonly view: DataView; readonly offset: number; readonly text: string }) => {
  Array.from(text).forEach((char, index) => {
    view.setUint8(offset + index, char.charCodeAt(0))
  })
}

const textAt = ({ bytes, offset }: { readonly bytes: Uint8Array; readonly offset: number }): string =>
  String.fromCharCode(...bytes.subarray(offset, offset + 4))

const toInt16 = (sample: number): number => Math.round(Math.max(-1, Math.min(1, sample)) * 0x7fff)
