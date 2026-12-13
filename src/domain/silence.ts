// The audible part of a clip: MP3s and many pack loops carry silence at their
// edges, which would spoil the length a loop is read from. Plain numbers in,
// sample indices out; decoding the audio is the caller's business.

/** From the first loud sample to one past the last one. */
export type AudibleRange =
  | { readonly type: 'audible'; readonly start: number; readonly end: number }
  | { readonly type: 'silent' }

export type AudibleRangeInput = {
  /** Sample amplitudes from -1 to 1, such as one channel of a decoded buffer. */
  readonly samples: ArrayLike<number>
  /** The amplitude below which a sample counts as silence, such as 0.001 (-60 dB). */
  readonly threshold: number
}

export const audibleRange = ({ samples, threshold }: AudibleRangeInput): AudibleRange => {
  const start = firstLoudIndex({ samples, threshold })
  if (start === undefined) return { type: 'silent' }
  return { type: 'audible', start, end: lastLoudIndex({ samples, threshold }) + 1 }
}

export type AudibleSecondsInput = { readonly range: AudibleRange; readonly sampleRate: number }

export const audibleSeconds = ({ range, sampleRate }: AudibleSecondsInput): number =>
  range.type === 'silent' ? 0 : (range.end - range.start) / sampleRate

// Plain loops: a clip holds hundreds of thousands of samples, and these stop at
// the first loud one instead of copying the buffer into an array.

const firstLoudIndex = ({ samples, threshold }: AudibleRangeInput): number | undefined => {
  for (let index = 0; index < samples.length; index++) {
    if (isLoud({ sample: samples[index], threshold })) return index
  }
  return undefined
}

const lastLoudIndex = ({ samples, threshold }: AudibleRangeInput): number => {
  for (let index = samples.length - 1; index >= 0; index--) {
    if (isLoud({ sample: samples[index], threshold })) return index
  }
  return -1
}

const isLoud = ({ sample, threshold }: { readonly sample: number | undefined; readonly threshold: number }): boolean =>
  sample !== undefined && Math.abs(sample) > threshold
