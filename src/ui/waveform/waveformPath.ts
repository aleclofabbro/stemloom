// The outline of a waveform as an SVG path, from the peaks of a clip: the
// upper edge through the highs, back along the lows. Drawn in a box of
// peaks.length × 2 units, centred on y = 1, and stretched to any size.

import type { Peak } from '../../adapters/audio/clip.ts'

// Quiet clips are scaled up to fill the box, up to this much.
const maxGain = 4
// Silence still shows as a thin centre line.
const minHalfHeight = 0.02

export const waveformPath = (peaks: readonly Peak[]): string => {
  if (peaks.length === 0) return ''
  const gain = gainFor(peaks)
  const highs = peaks.map(({ max }, index) => point({ x: index + 0.5, y: 1 - Math.max(max * gain, minHalfHeight) }))
  const lows = peaks.map(({ min }, index) => point({ x: index + 0.5, y: 1 - Math.min(min * gain, -minHalfHeight) }))
  return `M${[...highs, ...lows.reverse()].join('L')}Z`
}

const gainFor = (peaks: readonly Peak[]): number => {
  const loudest = Math.max(...peaks.map(({ min, max }) => Math.max(-min, max)))
  return loudest === 0 ? 1 : Math.min(maxGain, 1 / loudest)
}

const point = ({ x, y }: { readonly x: number; readonly y: number }): string =>
  `${String(round(x))},${String(round(y))}`

const round = (value: number): number => Math.round(value * 1000) / 1000
