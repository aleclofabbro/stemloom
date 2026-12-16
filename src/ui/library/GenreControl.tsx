// A fragment's genre, as a tag set in its line of metadata: type one, pick a
// suggestion, or clear it. Unknown shows as an empty, dashed field.

import { typedGenre, type Genre } from '../../domain/genre.ts'
import { valueOf, type Known } from '../../domain/known.ts'
import { provenanceOf } from './provenance.ts'

/** The id of the datalist that suggests genres; the library renders it once. */
export const genreSuggestionsId = 'genre-suggestions'

type GenreControlProps = {
  readonly genre: Known<Genre>
  /** "Genre of Lazy drums": every row has one, so each says whose it is. */
  readonly label: string
  readonly onChange: (genre: Known<Genre>) => void
}

export const GenreControl = ({ genre, label, onChange }: GenreControlProps) => {
  const value = valueOf(genre) ?? ''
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
        if (valueOf(typed) !== valueOf(genre)) onChange(typed)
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

const describe = (genre: Known<Genre>): string =>
  genre.type === 'unknown'
    ? 'Unknown genre. Type one, such as lo-fi or house.'
    : `Genre: ${provenanceOf(genre)} Type to change it, clear it to remove it.`
