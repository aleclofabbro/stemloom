// Collections: filters of the library saved under a name, to come back to a
// set of fragments the way one opens a folder. A fragment is in as many as
// its tags, tempo and the rest let it into, and joins one by being tagged,
// not by being put there. Saved again under the same name, a collection is
// replaced.

import type { LibraryFilter } from './library.ts'

export type Collection = { readonly name: string; readonly filter: LibraryFilter }

/** The name a text gives a collection: trimmed, single spaces; undefined when nothing is left of it. */
export const collectionNamed = (text: string): string | undefined => {
  const name = text.trim().replace(/\s+/g, ' ')
  return name === '' ? undefined : name
}

export type SavedCollectionInput = { readonly collections: readonly Collection[]; readonly collection: Collection }

/** The collections with this one saved: in the place of one of the same name, or after the others. */
export const withCollection = ({ collections, collection }: SavedCollectionInput): readonly Collection[] =>
  hasCollection({ collections, name: collection.name })
    ? collections.map((each) => (each.name === collection.name ? collection : each))
    : [...collections, collection]

export type CollectionNameInput = { readonly collections: readonly Collection[]; readonly name: string }

export const withoutCollection = ({ collections, name }: CollectionNameInput): readonly Collection[] =>
  collections.filter((each) => each.name !== name)

export const hasCollection = ({ collections, name }: CollectionNameInput): boolean => collections.some((each) => each.name === name)
