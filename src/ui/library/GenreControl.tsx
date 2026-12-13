// A fragment's genre, as a tag set in its line of metadata: type one, pick a
// suggestion, or clear it. Unknown shows as an empty, dashed field.

import { genreValueOf, typedGenre, type GenreSource, type GenreState } from '../../domain/genre.ts'

/** The id of the datalist that suggests genres; the library renders it once. */
export const genreSuggestionsId = 'genre-suggestions'

type GenreControlProps = {
  readonly genre: GenreState
  /** "Genre of Lazy drums": every row has one, so each says whose it is. */
  readonly label: string
  readonly onChange: (genre: GenreState) => void
}

export const GenreControl = ({ genre, label, onChange }: GenreControlProps) => {
  const value = genreValueOf(genre) ?? ''
  return (
    <input
      class={`input input--inline input--genre${genre.type === 'unknown' ? ' is-unknown' : ''}`}
      type="text"
      list={genreSuggestionsId}
      aria-label={label}
      placeholder="Genre?"
      title={describe(genre)}
      value={value}
      onChange={(event) => {
        const typed = typedGenre(event.currentTarget.value)
        // The field shows the fragment: it changes when the correction is recorded.
        event.currentTarget.value = value
        if (genreValueOf(typed) !== genreValueOf(genre)) onChange(typed)
      }}
    />
  )
}

type GenreSuggestionsProps = { readonly genres: readonly string[] }

export const GenreSuggestions = ({ genres }: GenreSuggestionsProps) => (
  <datalist id={genreSuggestionsId}>
    {genres.map((genre) => (
      <option key={genre} value={genre} />
    ))}
  </datalist>
)

const sourceNames: Readonly<Record<GenreSource, string>> = {
  brief: 'the brief',
  file_name: 'the file name',
  manual: 'you',
  demo: 'the demo pack',
}

const describe = (genre: GenreState): string =>
  genre.type === 'declared'
    ? `Genre declared by ${sourceNames[genre.source]}. Type to change it, clear it to remove it.`
    : 'Unknown genre. Type one, such as lo-fi or house.'
