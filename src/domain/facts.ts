// The history of a project: an append-only log of facts. The library and the
// song are not stored, they are what the facts add up to.

import type { AudioId, AudioRef, Fragment, FragmentId, FragmentMetadata, FragmentOrigin } from './fragment.ts'
import { applyGridEdit, emptyGrid, type Grid, type GridEdit, type GridEditProblem } from './grid.ts'

/** A fragment as a fact brings it in; its origin is the kind of fact. */
export type FragmentEntry = {
  readonly id: FragmentId
  readonly name: string
  readonly audio: AudioRef
  readonly metadata: FragmentMetadata
}

export type StemEntry = FragmentEntry & { readonly stemName: string }

/** Every fact has the moment it happened, ISO 8601. */
export type Fact =
  | {
      readonly type: 'fragment_imported'
      readonly at: string
      readonly fragment: FragmentEntry
      readonly fileName: string
    }
  | {
      readonly type: 'loop_generated'
      readonly at: string
      readonly fragment: FragmentEntry
      /** The Sound Effects description. */
      readonly brief: string
    }
  | {
      readonly type: 'section_generated'
      readonly at: string
      readonly fragment: FragmentEntry
      readonly prompt: string
    }
  | { readonly type: 'demo_loop_added'; readonly at: string; readonly fragment: FragmentEntry }
  | {
      readonly type: 'stems_separated'
      readonly at: string
      readonly parentId: FragmentId
      readonly stems: readonly StemEntry[]
    }
  | {
      readonly type: 'fragment_metadata_corrected'
      readonly at: string
      readonly fragmentId: FragmentId
      readonly metadata: FragmentMetadata
    }
  | { readonly type: 'grid_edited'; readonly at: string; readonly edit: GridEdit }

/** Why a fact in the log could not be applied; the rest of the log still is. */
export type FactRejection =
  | { readonly type: 'duplicate_fragment'; readonly fragmentId: FragmentId }
  | { readonly type: 'unknown_fragment'; readonly fragmentId: FragmentId }
  | { readonly type: 'grid_edit_failed'; readonly problem: GridEditProblem }

export type RejectedFact = { readonly fact: Fact; readonly reason: FactRejection }

export type Project = {
  /** In the order the fragments came in. */
  readonly library: readonly Fragment[]
  readonly song: Grid
  readonly rejected: readonly RejectedFact[]
}

export const emptyProject: Project = { library: [], song: emptyGrid, rejected: [] }

export const foldFacts = (facts: readonly Fact[]): Project =>
  facts.reduce((project, fact) => recordFact({ project, fact }), emptyProject)

export type RecordFactInput = { readonly project: Project; readonly fact: Fact }

/** The project after one more fact: what the UI does after appending to the log. */
export const recordFact = ({ project, fact }: RecordFactInput): Project => {
  switch (fact.type) {
    case 'fragment_imported':
    case 'loop_generated':
    case 'section_generated':
    case 'demo_loop_added':
      return addFragments({ project, fact, fragments: [fragmentOf(fact)] })
    case 'stems_separated':
      return separateStems({ project, fact })
    case 'fragment_metadata_corrected':
      return correctMetadata({ project, fact })
    case 'grid_edited':
      return editSong({ project, fact })
  }
}

/** Every audio the facts refer to: what a saved project must carry along. */
export const audioIdsIn = (facts: readonly Fact[]): readonly AudioId[] => [
  ...new Set(facts.flatMap((fact) => fragmentEntriesOf(fact).map(({ audio }) => audio.id))),
]

// --- one level down ---------------------------------------------------------------------------

type FactOf<T extends Fact['type']> = Extract<Fact, { readonly type: T }>

type NewFragmentFact = FactOf<'fragment_imported' | 'loop_generated' | 'section_generated' | 'demo_loop_added'>

const fragmentOf = (fact: NewFragmentFact): Fragment => ({ ...fact.fragment, origin: originOf(fact), addedAt: fact.at })

const originOf = (fact: NewFragmentFact): FragmentOrigin => {
  switch (fact.type) {
    case 'fragment_imported':
      return { type: 'imported', fileName: fact.fileName }
    case 'loop_generated':
      return { type: 'generated_loop', brief: fact.brief }
    case 'section_generated':
      return { type: 'generated_section', prompt: fact.prompt }
    case 'demo_loop_added':
      return { type: 'demo' }
  }
}

type AddFragmentsInput = RecordFactInput & { readonly fragments: readonly Fragment[] }

const addFragments = ({ project, fact, fragments }: AddFragmentsInput): Project => {
  const duplicate = fragments.find(({ id }) => isInLibrary({ project, fragmentId: id }))
  if (duplicate !== undefined)
    return reject({ project, fact, reason: { type: 'duplicate_fragment', fragmentId: duplicate.id } })
  return { ...project, library: [...project.library, ...fragments] }
}

type FactInput<T extends Fact['type']> = { readonly project: Project; readonly fact: FactOf<T> }

const separateStems = ({ project, fact }: FactInput<'stems_separated'>): Project => {
  if (!isInLibrary({ project, fragmentId: fact.parentId }))
    return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId: fact.parentId } })
  const stems = fact.stems.map(
    ({ stemName, ...entry }): Fragment => ({
      ...entry,
      origin: { type: 'stem_of', parentId: fact.parentId, stemName },
      addedAt: fact.at,
    }),
  )
  return addFragments({ project, fact, fragments: stems })
}

const correctMetadata = ({ project, fact }: FactInput<'fragment_metadata_corrected'>): Project => {
  if (!isInLibrary({ project, fragmentId: fact.fragmentId }))
    return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId: fact.fragmentId } })
  return {
    ...project,
    library: project.library.map((fragment) =>
      fragment.id === fact.fragmentId ? { ...fragment, metadata: fact.metadata } : fragment,
    ),
  }
}

// A loop cell must point at a fragment of the library.
const editSong = ({ project, fact }: FactInput<'grid_edited'>): Project => {
  const { edit } = fact
  const loopId = edit.type === 'set_cell' && edit.content.type === 'loop' ? edit.content.fragmentId : undefined
  if (loopId !== undefined && !isInLibrary({ project, fragmentId: loopId }))
    return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId: loopId } })
  const edited = applyGridEdit({ grid: project.song, edit })
  return edited.type === 'ok'
    ? { ...project, song: edited.value }
    : reject({ project, fact, reason: { type: 'grid_edit_failed', problem: edited.error } })
}

const reject = ({ project, fact, reason }: RecordFactInput & { readonly reason: FactRejection }): Project => ({
  ...project,
  rejected: [...project.rejected, { fact, reason }],
})

type InLibraryInput = { readonly project: Project; readonly fragmentId: FragmentId }

const isInLibrary = ({ project, fragmentId }: InLibraryInput): boolean =>
  project.library.some(({ id }) => id === fragmentId)

const fragmentEntriesOf = (fact: Fact): readonly FragmentEntry[] => {
  switch (fact.type) {
    case 'fragment_imported':
    case 'loop_generated':
    case 'section_generated':
    case 'demo_loop_added':
      return [fact.fragment]
    case 'stems_separated':
      return fact.stems
    case 'fragment_metadata_corrected':
    case 'grid_edited':
      return []
  }
}
