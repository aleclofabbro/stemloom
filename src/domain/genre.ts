// The genre of a fragment, as a tag: "lo-fi", "boom bap", "house". Declared by
// the brief, the file name or the user, or unknown. Names and briefs are read
// against a small closed vocabulary; a tag typed by hand can be any word.

import { declared, declaredIfAny, unknown, type DeclaredBy, type Known } from './known.ts'

/** A genre tag, lower case: one of the vocabulary, or any tag the user typed. */
export type Genre = string

// --- the vocabulary --------------------------------------------------------------------------

/**
 * The genres a name or a brief is read for, each with the ways it is written.
 * Spellings are compared as words: "LoFi_Keys", "lo-fi keys" and "Lo Fi Keys" all say lo-fi.
 */
const vocabulary: Readonly<Record<Genre, readonly string[]>> = {
  'lo-fi': ['lo fi', 'lofi'],
  'boom bap': ['boom bap', 'boombap'],
  'hip hop': ['hip hop', 'hiphop'],
  trap: ['trap'],
  drill: ['drill'],
  house: ['house'],
  techno: ['techno'],
  'drum and bass': ['drum and bass', 'drum n bass', 'drum bass', 'dnb'],
  ambient: ['ambient'],
  jazz: ['jazz', 'jazzy'],
  funk: ['funk', 'funky'],
  'r&b': ['r b', 'rnb'],
}

/** The genres of the vocabulary, for pickers to suggest. */
export const knownGenres: readonly Genre[] = Object.keys(vocabulary)

/**
 * The genre a text names: the first one written, when several are ("lo-fi hip
 * hop" is lo-fi). Undefined when it names none of the vocabulary.
 */
export const genreIn = (text: string): Genre | undefined => {
  const words = ` ${wordsOf(text)} `
  const found = Object.entries(vocabulary).flatMap(([genre, spellings]) =>
    spellings.flatMap((spelling) => {
      const at = words.indexOf(` ${spelling} `)
      return at === -1 ? [] : [{ genre, at }]
    }),
  )
  return found.reduce<{ readonly genre: Genre; readonly at: number } | undefined>(
    (first, each) => (first === undefined || each.at < first.at ? each : first),
    undefined,
  )?.genre
}

export type GenreInInput = { readonly text: string; readonly by: DeclaredBy }

/** What a text declares about the genre: the one it names, or unknown. */
export const declaredGenreIn = ({ text, by }: GenreInInput): Known<Genre> => declaredIfAny({ value: genreIn(text), by })

/**
 * A tag typed by hand: declared, whatever it says; blank clears it. A spelling
 * of the vocabulary becomes its genre, so "LoFi" and "lo-fi" filter together.
 */
export const typedGenre = (typed: string): Known<Genre> => {
  const genre = namedGenre(typed)
  return genre === undefined ? unknown : declared({ value: genre, by: 'user' })
}

/**
 * A genre named on its own, as a tag of a file or a generator names it:
 * "Hip-Hop" is hip hop, any other word is itself in lower case; blank is none.
 */
export const namedGenre = (named: string): Genre | undefined => {
  const tag = named.trim().replace(/\s+/g, ' ').toLowerCase()
  if (tag === '') return undefined
  return Object.entries(vocabulary).find(([, spellings]) => spellings.includes(wordsOf(tag)))?.[0] ?? tag
}

/** The text as lower case words, one space apart; "&" and "-" split words like any sign. */
const wordsOf = (text: string): string =>
  text
    .toLowerCase()
    .split(/[^\p{L}\d]+/u)
    .filter((word) => word !== '')
    .join(' ')
