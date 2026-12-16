// Collections: a filter of the library saved under a name, and taken away.
// Each is appended to the log, then folded; Undo takes either back.

import type { Collection } from '../domain/collections.ts'
import type { Fact } from '../domain/facts.ts'
import type { AppPorts } from './ports.ts'

export type SaveCollectionInput = { readonly ports: AppPorts; readonly collection: Collection }

export const saveCollection = async ({ ports, collection: { name, filter } }: SaveCollectionInput): Promise<Fact> => {
  const fact: Fact = { type: 'filter_saved', at: ports.now(), name, filter }
  await ports.store.appendFact(fact)
  return fact
}

export type RemoveCollectionInput = { readonly ports: AppPorts; readonly name: string }

export const removeCollection = async ({ ports, name }: RemoveCollectionInput): Promise<Fact> => {
  const fact: Fact = { type: 'filter_removed', at: ports.now(), name }
  await ports.store.appendFact(fact)
  return fact
}
