import type { SongRenderer } from '../../domain/fragment.ts'
import type { AudioFormat } from '../../domain/generation.ts'

export type RenderFileNameInput = { readonly from: string; readonly renderer: SongRenderer; readonly format: AudioFormat }

/** "Verse / Drums" rendered by ElevenMusic → "stemloom-verse-drums-elevenmusic.mp3". */
export const renderFileName = ({ from, renderer, format }: RenderFileNameInput): string => {
  const slug = from
    .toLowerCase()
    .replace(/[^a-z\d]+/g, '-')
    .replace(/^-|-$/g, '')
  return `stemloom-${slug === '' ? 'song' : slug}-${renderer}.${format}`
}
