// What the music generator says of a section it made: a title, a line of
// description, its genres and the styles of its plan ("90 BPM", "A minor
// key"). The brief is what was asked, this is what the model says it made:
// an estimate, never a declaration, and never in place of one. Its genres
// beyond the fragment's own are tags proposed, not put on; its title is a
// name proposed.

import type { FragmentMetadata } from './fragment.ts'
import { namedGenre, type Genre } from './genre.ts'
import { keysIn, type MusicalKey } from './key.ts'
import type { Confidence, Known } from './known.ts'
import { tagNamed, type TagName } from './tags.ts'

export type GeneratorDescription = {
  /** The reply it came with: a generated section's (an uploaded mix's plan could be another). */
  readonly from: 'detailed'
  readonly title: string
  readonly description: string
  /** As the generator wrote them: "hip-hop", "electronic". */
  readonly genres: readonly string[]
  /** The positive styles of the plan it made the section from. */
  readonly styles: readonly string[]
}

/**
 * The metadata with what the description estimates, where nothing better is
 * known: its first genre (likely), and a tempo or key its styles name (a rough
 * guess: the styles echo the prompt more than they measure the audio).
 */
export const estimatedFromDescription = ({
  metadata,
  description,
}: {
  readonly metadata: FragmentMetadata
  readonly description: GeneratorDescription
}): FragmentMetadata => ({
  ...metadata,
  genre: estimateUnlessDeclared({ known: metadata.genre, value: genresOf(description)[0], confidence: 'medium' }),
  bpm: estimateUnlessDeclared({ known: metadata.bpm, value: bpmInStyles(description.styles), confidence: 'low' }),
  key: estimateUnlessDeclared({ known: metadata.key, value: keyInStyles(description.styles), confidence: 'low' }),
})

export type ProposalsInput = {
  readonly description: GeneratorDescription | undefined
  readonly genre: Known<Genre>
  readonly tags: readonly TagName[]
}

/** The generator's genres as tags, but the fragment's own genre and the tags it has. */
export const proposedTagsOf = ({ description, genre, tags }: ProposalsInput): readonly TagName[] => {
  if (description === undefined) return []
  const own = genre.type === 'unknown' ? undefined : tagNamed(genre.value)
  return [...new Set(genresOf(description).flatMap((each) => tagNamed(each) ?? []))].filter(
    (tag) => tag !== own && !tags.includes(tag),
  )
}

export type ProposedNameInput = { readonly description: GeneratorDescription | undefined; readonly name: string }

/** The generator's title, when it is not the name already. */
export const proposedNameOf = ({ description, name }: ProposedNameInput): string | undefined => {
  const title = description?.title.trim() ?? ''
  return title === '' || title === name ? undefined : title
}

// --- one level down ------------------------------------------------------------------

const genresOf = (description: GeneratorDescription): readonly Genre[] =>
  description.genres.flatMap((genre) => namedGenre(genre) ?? [])

type EstimateInput<T> = { readonly known: Known<T>; readonly value: T | undefined; readonly confidence: Confidence }

const estimateUnlessDeclared = <T>({ known, value, confidence }: EstimateInput<T>): Known<T> =>
  known.type === 'declared' || value === undefined ? known : { type: 'estimated', value, by: 'api', confidence }

const plausibleBpm = { min: 40, max: 300 } as const

// "90 BPM", "120bpm": the one tempo the styles name; none if they name several.
const bpmInStyles = (styles: readonly string[]): number | undefined => {
  const named = new Set(styles.flatMap((style) => [...style.matchAll(/(\d+(?:\.\d+)?)\s*bpm\b/gi)].map((match) => Number(match[1]))))
  const [bpm] = named
  return named.size === 1 && bpm !== undefined && bpm >= plausibleBpm.min && bpm <= plausibleBpm.max ? bpm : undefined
}

// "A minor key": the one key the styles name; none if they name several.
const keyInStyles = (styles: readonly string[]): MusicalKey | undefined => {
  const keys = styles.flatMap((style) => keysIn(style))
  const [first] = keys
  return first !== undefined && keys.every(({ tonic, mode }) => tonic === first.tonic && mode === first.mode) ? first : undefined
}
