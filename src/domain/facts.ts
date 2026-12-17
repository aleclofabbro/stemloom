// The history of a project: an append-only log of facts. The library and the
// song are not stored, they are what the facts add up to.

import { omit } from 'radashi'
import { hasCollection, withCollection, withoutCollection, type Collection } from './collections.ts'
import { estimatedFromDescription, type GeneratorDescription } from './generatorDescription.ts'
import {
  describedWith,
  type AudioId,
  type AudioRef,
  type Fragment,
  type FragmentId,
  type FragmentMetadata,
  type FragmentOrigin,
  type MetadataPatch,
  type SongRenderSource,
} from './fragment.ts'
import {
  applyGridEdit,
  emptyGrid,
  gridAt,
  withoutFragment,
  type Grid,
  type GridEdit,
  type GridEditProblem,
  type GridPath,
} from './grid.ts'
import type { LibraryFilter } from './library.ts'
import { isNoClipTweak, noClipTweak, type ClipTweak } from './tweak.ts'
import { retagged, type TagColor, type TagColors, type TagName, noTagColors } from './tags.ts'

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
      /** Tags it comes in with: the folder it was dropped in. Facts written before tags have none. */
      readonly tags: readonly TagName[]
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
  | {
      readonly type: 'demo_loop_added'
      readonly at: string
      readonly fragment: FragmentEntry
      /** Tags the pack gives it. Facts written before tags have none. */
      readonly tags: readonly TagName[]
    }
  /** The song of a grid, played again from end to end by a renderer. */
  | { readonly type: 'song_rendered'; readonly at: string; readonly fragment: FragmentEntry; readonly source: SongRenderSource }
  | {
      readonly type: 'stems_separated'
      readonly at: string
      readonly parentId: FragmentId
      readonly stems: readonly StemEntry[]
    }
  /**
   * What is known of a fragment, changed: only the fields that change, so that
   * two changes in quick succession each keep the other's.
   */
  | {
      readonly type: 'fragment_described'
      readonly at: string
      readonly fragmentId: FragmentId
      readonly patch: MetadataPatch
    }
  /**
   * What the generator said of a section it made, recorded with it: kept as
   * said, and read as estimates where nothing is declared. Not a step.
   */
  | ({ readonly type: 'fragment_api_described'; readonly at: string; readonly fragmentId: FragmentId } & GeneratorDescription)
  /**
   * Tags put on some fragments and taken off them: a difference, not the
   * whole list, so that two changes in quick succession each keep the other's.
   */
  | {
      readonly type: 'fragment_tags_changed'
      readonly at: string
      readonly fragmentIds: readonly FragmentId[]
      readonly add: readonly TagName[]
      readonly remove: readonly TagName[]
    }
  /** A colour picked for a tag, in place of the one of its name. */
  | { readonly type: 'tag_styled'; readonly at: string; readonly tag: TagName; readonly color: TagColor }
  /** A filter of the library kept under a name, in place of one of that name. Facts written before collections have none. */
  | { readonly type: 'filter_saved'; readonly at: string; readonly name: string; readonly filter: LibraryFilter }
  | { readonly type: 'filter_removed'; readonly at: string; readonly name: string }
  /**
   * How a fragment plays in every cell that holds it: only what changes, so
   * that two changes in quick succession each keep the other's.
   */
  | { readonly type: 'clip_tweaked'; readonly at: string; readonly fragmentId: FragmentId; readonly tweak: Partial<ClipTweak> }
  /** A new name for a fragment: what the library and the cells show. */
  | { readonly type: 'fragment_renamed'; readonly at: string; readonly fragmentId: FragmentId; readonly name: string }
  /**
   * The fragment leaves the library, and the cells that played it are emptied
   * with it: one step, undone as one. Its audio stays, for the undo.
   */
  | { readonly type: 'fragment_removed'; readonly at: string; readonly fragmentId: FragmentId }
  | { readonly type: 'grid_edited'; readonly at: string; readonly edit: GridEdit }
  /**
   * The grid at `path` is the one composed from this seed: the edits recorded
   * at the same moment put it there. What Reshuffle goes on from after a reload.
   */
  | { readonly type: 'song_composed'; readonly at: string; readonly path: GridPath; readonly seed: number }
  /** The last step is taken back: the log keeps both the step and its undoing. */
  | { readonly type: 'step_undone'; readonly at: string }
  /** The step last taken back is taken again. */
  | { readonly type: 'step_redone'; readonly at: string }

/** Why a fact in the log could not be applied; the rest of the log still is. */
export type FactRejection =
  | { readonly type: 'duplicate_fragment'; readonly fragmentId: FragmentId }
  | { readonly type: 'unknown_fragment'; readonly fragmentId: FragmentId }
  | { readonly type: 'grid_edit_failed'; readonly problem: GridEditProblem }
  | { readonly type: 'nothing_to_undo' }
  | { readonly type: 'nothing_to_redo' }
  /** The grid a composition was recorded for is not in the song. */
  | { readonly type: 'composed_grid_missing' }
  | { readonly type: 'unknown_collection'; readonly name: string }

export type RejectedFact = { readonly fact: Fact; readonly reason: FactRejection }

/** The grid the composer last put in place, and the seed it came from. */
export type Composed = {
  readonly seed: number
  /** Where in the song: empty for the song itself. */
  readonly path: GridPath
  /** As composed: once it is edited by hand, the grid at `path` differs from it. */
  readonly grid: Grid
}

/** The project as a step found it, or left it: what Undo and Redo go back to. */
export type Moment = Pick<Project, 'library' | 'song' | 'removed' | 'composed' | 'tagColors' | 'collections'>

/**
 * A step is what one gesture changed: the edits and corrections recorded at
 * the same moment (a composed song is many edits, one step). Fragments coming
 * into the library are not steps: Undo never takes audio away.
 */
export type History = {
  /** The moments Undo goes back to, the nearest last. */
  readonly past: readonly Moment[]
  /** The moments Redo goes on to, the nearest last; a new step empties it. */
  readonly future: readonly Moment[]
  /** When the step still being recorded began; undefined between steps. */
  readonly stepAt: string | undefined
}

export type Project = {
  /** In the order the fragments came in. */
  readonly library: readonly Fragment[]
  readonly song: Grid
  /** The fragments taken out of the library, in the order they went. */
  readonly removed: readonly FragmentId[]
  /** The last composition, if any. */
  readonly composed: Composed | undefined
  /** The colours picked for tags. */
  readonly tagColors: TagColors
  /** The filters saved under a name, in the order they were first saved. */
  readonly collections: readonly Collection[]
  readonly rejected: readonly RejectedFact[]
  readonly history: History
}

const noHistory: History = { past: [], future: [], stepAt: undefined }

export const emptyProject: Project = {
  library: [],
  song: emptyGrid,
  removed: [],
  composed: undefined,
  tagColors: noTagColors,
  collections: [],
  rejected: [],
  history: noHistory,
}

export const canUndo = ({ history }: Project): boolean => history.past.length > 0

export const canRedo = ({ history }: Project): boolean => history.future.length > 0

export const foldFacts = (facts: readonly Fact[]): Project =>
  facts.reduce((project, fact) => recordFact({ project, fact }), emptyProject)

export type RecordFactInput = { readonly project: Project; readonly fact: Fact }

/** The project after one more fact: what the UI does after appending to the log. */
export const recordFact = ({ project, fact }: RecordFactInput): Project => {
  switch (fact.type) {
    case 'step_undone':
      return stepBack({ project, fact })
    case 'step_redone':
      return stepForward({ project, fact })
    default:
      return rememberStep({ before: project, after: changeProject({ project, fact }), fact })
  }
}

/** Every audio the facts refer to: what a saved project must carry along. */
export const audioIdsIn = (facts: readonly Fact[]): readonly AudioId[] => [
  ...new Set(facts.flatMap((fact) => fragmentEntriesOf(fact).map(({ audio }) => audio.id))),
]

// --- one level down: steps, back and forth ------------------------------------------------------

type FactOf<T extends Fact['type']> = Extract<Fact, { readonly type: T }>

type ChangingFact = Exclude<Fact, FactOf<'step_undone' | 'step_redone'>>

type RememberStepInput = { readonly before: Project; readonly after: Project; readonly fact: ChangingFact }

// The first fact of a step keeps the moment before it; the facts that follow at the same moment add to the step.
const rememberStep = ({ before, after, fact }: RememberStepInput): Project => {
  const changed =
    after.song !== before.song ||
    after.library !== before.library ||
    after.tagColors !== before.tagColors ||
    after.collections !== before.collections
  if (!isUndoable(fact) || !changed || before.history.stepAt === fact.at) return after
  return { ...after, history: { past: [...before.history.past, momentOf(before)], future: [], stepAt: fact.at } }
}

const undoableFacts: ReadonlySet<Fact['type']> = new Set([
  'grid_edited',
  'fragment_described',
  'fragment_tags_changed',
  'tag_styled',
  'filter_saved',
  'filter_removed',
  'fragment_renamed',
  'fragment_removed',
  'clip_tweaked',
])

const isUndoable = (fact: ChangingFact): boolean => undoableFacts.has(fact.type)

const momentOf = ({ library, song, removed, composed, tagColors, collections }: Project): Moment => ({
  library,
  song,
  removed,
  composed,
  tagColors,
  collections,
})

const stepBack = ({ project, fact }: FactInput<'step_undone'>): Project => {
  const { past, future } = project.history
  const moment = past.at(-1)
  if (moment === undefined) return reject({ project, fact, reason: { type: 'nothing_to_undo' } })
  return {
    ...backTo({ project, moment }),
    history: { past: past.slice(0, -1), future: [...future, momentOf(project)], stepAt: undefined },
  }
}

const stepForward = ({ project, fact }: FactInput<'step_redone'>): Project => {
  const { past, future } = project.history
  const moment = future.at(-1)
  if (moment === undefined) return reject({ project, fact, reason: { type: 'nothing_to_redo' } })
  return {
    ...backTo({ project, moment }),
    history: { past: [...past, momentOf(project)], future: future.slice(0, -1), stepAt: undefined },
  }
}

type BackToInput = { readonly project: Project; readonly moment: Moment }

// The moment as it was; the fragments that came in since stay, after its own.
const backTo = ({ project, moment }: BackToInput): Project => ({
  ...project,
  ...moment,
  library: [...moment.library, ...project.library.filter(({ id }) => cameInSince({ moment, fragmentId: id }))],
})

type CameInSinceInput = { readonly moment: Moment; readonly fragmentId: FragmentId }

// Neither in the library of the moment nor taken out of it by then.
const cameInSince = ({ moment, fragmentId }: CameInSinceInput): boolean =>
  !moment.library.some(({ id }) => id === fragmentId) && !moment.removed.includes(fragmentId)

// --- one level down: what each fact changes ---------------------------------------------------------

const changeProject = ({ project, fact }: { readonly project: Project; readonly fact: ChangingFact }): Project => {
  switch (fact.type) {
    case 'fragment_imported':
    case 'loop_generated':
    case 'section_generated':
    case 'demo_loop_added':
    case 'song_rendered':
      return addFragments({ project, fact, fragments: [fragmentOf(fact)] })
    case 'stems_separated':
      return separateStems({ project, fact })
    case 'fragment_described':
      return describeFragment({ project, fact })
    case 'fragment_api_described':
      return describeFromGenerator({ project, fact })
    case 'fragment_tags_changed':
      return changeTags({ project, fact })
    case 'tag_styled':
      return { ...project, tagColors: { ...project.tagColors, [fact.tag]: fact.color } }
    case 'filter_saved':
      return {
        ...project,
        collections: withCollection({ collections: project.collections, collection: { name: fact.name, filter: fact.filter } }),
      }
    case 'filter_removed':
      return removeCollection({ project, fact })
    case 'fragment_renamed':
      return renameFragment({ project, fact })
    case 'clip_tweaked':
      return tweakClip({ project, fact })
    case 'fragment_removed':
      return removeFragment({ project, fact })
    case 'grid_edited':
      return editSong({ project, fact })
    case 'song_composed':
      return rememberComposition({ project, fact })
  }
}

type NewFragmentFact = FactOf<'fragment_imported' | 'loop_generated' | 'section_generated' | 'demo_loop_added' | 'song_rendered'>

const fragmentOf = (fact: NewFragmentFact): Fragment => ({
  ...fact.fragment,
  origin: originOf(fact),
  addedAt: fact.at,
  tags: fact.type === 'fragment_imported' || fact.type === 'demo_loop_added' ? fact.tags : [],
})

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
    case 'song_rendered':
      return { type: 'rendered_song', ...fact.source }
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
      tags: [],
    }),
  )
  return addFragments({ project, fact, fragments: stems })
}

const describeFragment = ({ project, fact }: FactInput<'fragment_described'>): Project =>
  changeFragment({
    project,
    fact,
    change: (fragment) => ({ ...fragment, metadata: describedWith({ metadata: fragment.metadata, patch: fact.patch }) }),
  })

const describeFromGenerator = ({ project, fact }: FactInput<'fragment_api_described'>): Project => {
  const description: GeneratorDescription = omit(fact, ['type', 'at', 'fragmentId'])
  return changeFragment({
    project,
    fact,
    change: (fragment) => ({
      ...fragment,
      metadata: estimatedFromDescription({ metadata: fragment.metadata, description }),
      generatorDescription: description,
    }),
  })
}

const renameFragment = ({ project, fact }: FactInput<'fragment_renamed'>): Project =>
  changeFragment({ project, fact, change: (fragment) => ({ ...fragment, name: fact.name }) })

// No tweak at all is no tweak: the fragment is as one never tweaked, field and all.
const tweakClip = ({ project, fact }: FactInput<'clip_tweaked'>): Project =>
  changeFragment({
    project,
    fact,
    change: (fragment) => {
      const tweak = { ...(fragment.tweak ?? noClipTweak), ...fact.tweak }
      const untweaked = omit(fragment, ['tweak'])
      return isNoClipTweak(tweak) ? untweaked : { ...untweaked, tweak }
    },
  })

// Every fragment named must be in the library: a change to some of them only is not the change recorded.
const changeTags = ({ project, fact }: FactInput<'fragment_tags_changed'>): Project => {
  const missing = fact.fragmentIds.find((fragmentId) => !isInLibrary({ project, fragmentId }))
  if (missing !== undefined) return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId: missing } })
  return {
    ...project,
    library: project.library.map((fragment) =>
      fact.fragmentIds.includes(fragment.id) ? { ...fragment, tags: retagged({ tags: fragment.tags, add: fact.add, remove: fact.remove }) } : fragment,
    ),
  }
}

type ChangeFragmentInput = {
  readonly project: Project
  readonly fact: FactOf<'fragment_described' | 'fragment_api_described' | 'fragment_renamed' | 'clip_tweaked'>
  readonly change: (fragment: Fragment) => Fragment
}

const changeFragment = ({ project, fact, change }: ChangeFragmentInput): Project => {
  if (!isInLibrary({ project, fragmentId: fact.fragmentId }))
    return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId: fact.fragmentId } })
  return {
    ...project,
    library: project.library.map((fragment) => (fragment.id === fact.fragmentId ? change(fragment) : fragment)),
  }
}

const removeFragment = ({ project, fact }: FactInput<'fragment_removed'>): Project => {
  const { fragmentId } = fact
  if (!isInLibrary({ project, fragmentId })) return reject({ project, fact, reason: { type: 'unknown_fragment', fragmentId } })
  return {
    ...project,
    library: project.library.filter(({ id }) => id !== fragmentId),
    song: withoutFragment({ grid: project.song, fragmentId }),
    removed: [...project.removed, fragmentId],
  }
}

const removeCollection = ({ project, fact }: FactInput<'filter_removed'>): Project => {
  const { collections } = project
  if (!hasCollection({ collections, name: fact.name }))
    return reject({ project, fact, reason: { type: 'unknown_collection', name: fact.name } })
  return { ...project, collections: withoutCollection({ collections, name: fact.name }) }
}

const rememberComposition = ({ project, fact }: FactInput<'song_composed'>): Project => {
  const grid = gridAt({ grid: project.song, path: fact.path })
  if (grid === undefined) return reject({ project, fact, reason: { type: 'composed_grid_missing' } })
  return { ...project, composed: { seed: fact.seed, path: fact.path, grid } }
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
    case 'song_rendered':
      return [fact.fragment]
    case 'stems_separated':
      return fact.stems
    case 'fragment_described':
    case 'fragment_api_described':
    case 'fragment_tags_changed':
    case 'tag_styled':
    case 'filter_saved':
    case 'filter_removed':
    case 'fragment_renamed':
    case 'clip_tweaked':
    case 'fragment_removed':
    case 'grid_edited':
    case 'song_composed':
    case 'step_undone':
    case 'step_redone':
      return []
  }
}
