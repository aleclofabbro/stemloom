// Tagging fragments: tags put on and taken off, a colour picked for a tag, a
// tag renamed across the library. Each is appended to the log, then folded.

import type { Collection } from '../domain/collections.ts'
import type { Fact } from '../domain/facts.ts'
import type { Fragment, FragmentId } from '../domain/fragment.ts'
import { tagRenaming, type TagChange, type TagColor, type TagColors, type TagName } from '../domain/tags.ts'
import type { AppPorts } from './ports.ts'

export type ChangeTagsInput = TagChange & { readonly ports: AppPorts; readonly fragmentIds: readonly FragmentId[] }

/** Tags put on and taken off these fragments: one step, which Undo takes back. */
export const changeTags = async ({ ports, fragmentIds, add, remove }: ChangeTagsInput): Promise<Fact> => {
  const fact: Fact = { type: 'fragment_tags_changed', at: ports.now(), fragmentIds, add, remove }
  await ports.store.appendFact(fact)
  return fact
}

export type StyleTagInput = { readonly ports: AppPorts; readonly tag: TagName; readonly color: TagColor }

export const styleTag = async ({ ports, tag, color }: StyleTagInput): Promise<Fact> => {
  const fact: Fact = { type: 'tag_styled', at: ports.now(), tag, color }
  await ports.store.appendFact(fact)
  return fact
}

export type RenameTagInput = {
  readonly ports: AppPorts
  readonly library: readonly Fragment[]
  readonly colors: TagColors
  readonly collections: readonly Collection[]
  readonly from: TagName
  readonly to: TagName
}

/** The tag changed on every fragment that has it and in every collection, its colour along: one step. */
export const renameTag = async ({ ports, library, colors, collections, from, to }: RenameTagInput): Promise<readonly Fact[]> => {
  const facts = tagRenaming({ library, colors, collections, from, to, at: ports.now() })
  if (facts.length > 0) await ports.store.appendFacts(facts)
  return facts
}
