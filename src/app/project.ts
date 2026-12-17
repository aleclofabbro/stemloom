// The project as a whole: fragments corrected, renamed or removed, and the
// project file that saves it or moves it to another browser.

import { readProjectFile, writeProjectFile, type ProjectFileProblem } from '../adapters/storage/projectFile.ts'
import type { ProjectStore } from '../adapters/storage/indexedDbStore.ts'
import type { ProjectContents } from '../adapters/storage/projectContents.ts'
import type { Fact } from '../domain/facts.ts'
import type { FragmentId, MetadataPatch } from '../domain/fragment.ts'
import type { Result } from '../domain/result.ts'
import type { ClipTweak } from '../domain/tweak.ts'
import type { AppPorts } from './ports.ts'

export type DescribeFragmentInput = {
  readonly ports: AppPorts
  readonly fragmentId: FragmentId
  /** Only the fields that change. */
  readonly patch: MetadataPatch
}

export const describeFragment = async ({ ports, fragmentId, patch }: DescribeFragmentInput): Promise<Fact> => {
  const fact: Fact = { type: 'fragment_described', at: ports.now(), fragmentId, patch }
  await ports.store.appendFact(fact)
  return fact
}

export type RenameFragmentInput = { readonly ports: AppPorts; readonly fragmentId: FragmentId; readonly name: string }

export const renameFragment = async ({ ports, fragmentId, name }: RenameFragmentInput): Promise<Fact> => {
  const fact: Fact = { type: 'fragment_renamed', at: ports.now(), fragmentId, name }
  await ports.store.appendFact(fact)
  return fact
}

export type TweakClipInput = {
  readonly ports: AppPorts
  readonly fragmentId: FragmentId
  /** Only what changes. */
  readonly tweak: Partial<ClipTweak>
}

/** How the fragment plays in every cell that holds it: one step, which Undo takes back. */
export const tweakClip = async ({ ports, fragmentId, tweak }: TweakClipInput): Promise<Fact> => {
  const fact: Fact = { type: 'clip_tweaked', at: ports.now(), fragmentId, tweak }
  await ports.store.appendFact(fact)
  return fact
}

export type RemoveFragmentInput = { readonly ports: AppPorts; readonly fragmentId: FragmentId }

/** Out of the library, and out of every cell that played it: one step, which Undo takes back. */
export const removeFragment = async ({ ports, fragmentId }: RemoveFragmentInput): Promise<Fact> => {
  const fact: Fact = { type: 'fragment_removed', at: ports.now(), fragmentId }
  await ports.store.appendFact(fact)
  return fact
}

type StoreInput = { readonly store: Pick<ProjectStore, 'readContents' | 'replaceContents'> }

export const exportProject = async ({ store }: StoreInput): Promise<Uint8Array> =>
  writeProjectFile(await store.readContents())

export type ReadProjectInput = { readonly file: Uint8Array }

/** What a project file holds, checked through: nothing is replaced yet, so the question can wait for a file that opens. */
export const readProject = ({ file }: ReadProjectInput): Result<ProjectContents, ProjectFileProblem> => readProjectFile(file)

export type OpenProjectInput = { readonly store: Pick<ProjectStore, 'replaceContents'>; readonly contents: ProjectContents }

/** Puts the project read from a file in place of this one; gives back its facts. */
export const openProject = async ({ store, contents }: OpenProjectInput): Promise<readonly Fact[]> => {
  await store.replaceContents(contents)
  return contents.facts
}
