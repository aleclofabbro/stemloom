/** "Verse / Drums" → "stemloom-verse-drums.wav". */
export const wavFileName = (label: string): string => {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z\d]+/g, '-')
    .replace(/^-|-$/g, '')
  return `stemloom-${slug === '' ? 'mix' : slug}.wav`
}
