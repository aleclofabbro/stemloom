// The Compose panel's own fields as set, and what they mean for the
// composition: the complexity and the seed. What it composes from is the
// library's filter, whose genre, tempo and key the panel also shows.

import { defaultComplexity, defaultSeed, type Complexity, type NestingDepth } from '../../domain/compose.ts'
import type { Seed } from '../../domain/random.ts'
import type { FilterForm } from '../library/filterForm.ts'

export type ComposeForm = {
  readonly tracks: number
  readonly sections: number
  readonly depth: NestingDepth
  /** In percent, as the sliders set it. */
  readonly densityPercent: number
  readonly varietyPercent: number
  readonly seed: Seed
}

export const initialComposeForm: ComposeForm = {
  tracks: defaultComplexity.tracks,
  sections: defaultComplexity.sections,
  depth: defaultComplexity.depth,
  densityPercent: Math.round(defaultComplexity.density * 100),
  varietyPercent: Math.round(defaultComplexity.variety * 100),
  seed: defaultSeed,
}

/** The seed of the first song made from the demo pack: picked by hand: drums, bass, pad and keys, each with something to play. */
export const demoStartSeed: Seed = 60

export type ShapedByMoreInput = { readonly form: ComposeForm; readonly filter: FilterForm }

/** True when a field kept under "More", the filter's tempo and key among them, is set: the panel then opens with them in sight. */
export const isShapedByMore = ({ form, filter }: ShapedByMoreInput): boolean =>
  filter.bpmMin !== '' ||
  filter.bpmMax !== '' ||
  filter.key !== '' ||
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
