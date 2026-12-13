// The project as a whole: metadata corrections, and the project file that
// saves it or moves it to another browser.

import { readProjectFile, writeProjectFile, type ProjectFileProblem } from '../adapters/storage/projectFile.ts'
import type { ProjectStore } from '../adapters/storage/indexedDbStore.ts'
import type { Fact } from '../domain/facts.ts'
import type { FragmentId, FragmentMetadata } from '../domain/fragment.ts'
import { ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'

export type CorrectMetadataInput = {
  readonly ports: AppPorts
  readonly fragmentId: FragmentId
  readonly metadata: FragmentMetadata
}

export const correctMetadata = async ({ ports, fragmentId, metadata }: CorrectMetadataInput): Promise<Fact> => {
  const fact: Fact = { type: 'fragment_metadata_corrected', at: ports.now(), fragmentId, metadata }
  await ports.store.appendFact(fact)
  return fact
}

type StoreInput = { readonly store: Pick<ProjectStore, 'readContents' | 'replaceContents'> }

export const exportProject = async ({ store }: StoreInput): Promise<Uint8Array> =>
  writeProjectFile(await store.readContents())

export type ImportProjectInput = StoreInput & { readonly file: Uint8Array }

/** Puts the project in the file in place of this one; gives back its facts. */
export const importProject = async ({
  store,
  file,
}: ImportProjectInput): Promise<Result<readonly Fact[], ProjectFileProblem>> => {
  const contents = readProjectFile(file)
  if (contents.type === 'failed') return contents
  await store.replaceContents(contents.value)
  return ok(contents.value.facts)
}
