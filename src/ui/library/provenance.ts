// Where a value of the metadata comes from, in words: what the title of each
// field says when it is pointed at.

import type { Confidence, DeclaredBy, EstimatedBy, Known } from '../../domain/known.ts'

const declarers: Readonly<Record<DeclaredBy, string>> = {
  user: 'you',
  brief: 'the brief',
  file_name: 'the file name',
  file_tags: 'the tags in the file',
  demo: 'the demo pack',
  parent: 'the fragment it was separated from',
  separation: 'the stem separation',
  grid: 'the grid it was rendered from',
  unrecorded: 'a source not recorded',
}

const estimators: Readonly<Record<EstimatedBy, string>> = {
  duration: 'its length',
  api: 'the generator',
}

const confidences: Readonly<Record<Confidence, string>> = {
  low: 'a rough guess',
  medium: 'likely',
  high: 'nearly sure',
}

/** "Declared by the file name.", "Estimated from its length: a rough guess.", "Unknown." */
export const provenanceOf = (known: Known<unknown>): string => {
  switch (known.type) {
    case 'declared':
      return `Declared by ${declarers[known.by]}.`
    case 'estimated':
      return `Estimated from ${estimators[known.by]}: ${confidences[known.confidence]}.`
    case 'unknown':
      return 'Unknown.'
  }
}

/** The mark of a value that is only estimated: "~", as the grid writes a tempo it guessed. */
export const estimateMark = (known: Known<unknown>): string => (known.type === 'estimated' ? '~' : '')
