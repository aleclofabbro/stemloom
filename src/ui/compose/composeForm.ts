// The Compose panel's fields as set, and what they mean for the composition:
// the filters, the complexity and the seed.

import { defaultComplexity, defaultSeed, type Complexity, type CompositionFilter, type NestingDepth } from '../../domain/compose.ts'
import type { Seed } from '../../domain/random.ts'
import { emptyFilterForm, libraryFilterOf } from '../library/filterForm.ts'

export type ComposeForm = {
  /** Empty for any genre. */
  readonly genre: string
  readonly bpmMin: string
  readonly bpmMax: string
  /** A short key name, "Am"; empty for any key. */
  readonly key: string
  readonly tracks: number
  readonly sections: number
  readonly depth: NestingDepth
  /** In percent, as the sliders set it. */
  readonly densityPercent: number
  readonly varietyPercent: number
  readonly seed: Seed
}

export const initialComposeForm: ComposeForm = {
  genre: '',
  bpmMin: '',
  bpmMax: '',
  key: '',
  tracks: defaultComplexity.tracks,
  sections: defaultComplexity.sections,
  depth: defaultComplexity.depth,
  densityPercent: Math.round(defaultComplexity.density * 100),
  varietyPercent: Math.round(defaultComplexity.variety * 100),
  seed: defaultSeed,
}

/** The seed of the first song made from the demo pack: picked by hand: drums, bass, pad and keys, each with something to play. */
export const demoStartSeed: Seed = 60

/** Read like the library's filters: blank fields filter nothing. */
export const compositionFilterOf = ({ genre, bpmMin, bpmMax, key }: ComposeForm): CompositionFilter => {
  const { genre: genreFilter, bpmRange, key: keyFilter } = libraryFilterOf({ ...emptyFilterForm, genre, bpmMin, bpmMax, key })
  return {
    ...(genreFilter === undefined ? {} : { genre: genreFilter }),
    ...(bpmRange === undefined ? {} : { bpmRange }),
    ...(keyFilter === undefined ? {} : { key: keyFilter }),
  }
}

/** True when a field kept under "More" is not at its default: the panel then opens with them in sight. */
export const isShapedByMore = (form: ComposeForm): boolean =>
  form.bpmMin !== initialComposeForm.bpmMin ||
  form.bpmMax !== initialComposeForm.bpmMax ||
  form.key !== initialComposeForm.key ||
  form.depth !== initialComposeForm.depth ||
  form.densityPercent !== initialComposeForm.densityPercent ||
  form.varietyPercent !== initialComposeForm.varietyPercent

export const complexityOf = (form: ComposeForm): Complexity => ({
  tracks: form.tracks,
  sections: form.sections,
  depth: form.depth,
  density: form.densityPercent / 100,
  variety: form.varietyPercent / 100,
})

export const nestingDepths: readonly NestingDepth[] = [0, 1, 2]

export const nestingLabels: Readonly<Record<NestingDepth, string>> = { 0: 'None', 1: '1 level', 2: '2 levels' }
