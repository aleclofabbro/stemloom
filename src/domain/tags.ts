// Tags: free words put on fragments, many to a fragment, to find and group
// them ("pack/lofi-vol1", "favourites", "verse ideas"). A tag is its name,
// written one way: two spellings of the same name are the same tag. A slash
// groups tags under their first part, the way a folder would, without a
// fragment having to be in only one. Each tag has a colour of a small
// palette, picked from its name until someone picks another.

import type { Collection } from './collections.ts'
import type { Fact } from './facts.ts'
import type { Fragment, FragmentId } from './fragment.ts'
import { tagRenamedInFilter } from './library.ts'

/** A tag as written by `tagNamed`: lower case, single spaces, no blank parts around its slashes. */
export type TagName = string

/** One of the palette's colours, by its place in it. */
export type TagColor = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8

export const tagColors: readonly TagColor[] = [1, 2, 3, 4, 5, 6, 7, 8]

/** The colours someone picked, by tag; a tag missing here has the colour of its name. */
export type TagColors = Readonly<Partial<Record<TagName, TagColor>>>

export const noTagColors: TagColors = {}

/**
 * The tag a text names: "  Pack / LoFi  Vol1 " is "pack/lofi vol1". Undefined
 * when nothing is left of it.
 */
export const tagNamed = (text: string): TagName | undefined => {
  const parts = text
    .split('/')
    .map((part) => part.trim().replace(/\s+/g, ' ').toLowerCase())
    .filter((part) => part !== '')
  return parts.length === 0 ? undefined : parts.join('/')
}

/** The tag a dropped folder gives the files in it: "Lofi Vol1" is "pack/lofi vol1". */
export const packTagOf = (folder: string): TagName | undefined => {
  const name = tagNamed(folder.replaceAll('/', ' '))
  return name === undefined ? undefined : `pack/${name}`
}

/** What a tag is grouped under, "pack" for "pack/lofi vol1"; undefined for a tag without a slash. */
export const groupOfTag = (tag: TagName): string | undefined => {
  const slash = tag.indexOf('/')
  return slash === -1 ? undefined : tag.slice(0, slash)
}

export type TagGroup = { readonly group: string | undefined; readonly tags: readonly TagName[] }

/** Tags in alphabetical order, those of a group together; the ungrouped first. */
export const groupedTags = (tags: readonly TagName[]): readonly TagGroup[] => {
  const sorted = [...new Set(tags)].sort()
  const named = [...new Set(sorted.flatMap((tag) => groupOfTag(tag) ?? []))]
  const groups = sorted.some((tag) => groupOfTag(tag) === undefined) ? [undefined, ...named] : named
  return groups.map((group) => ({ group, tags: sorted.filter((tag) => groupOfTag(tag) === group) }))
}

/** Every tag of the library, each once, in alphabetical order. */
export const tagsInLibrary = (library: readonly Fragment[]): readonly TagName[] =>
  [...new Set(library.flatMap(({ tags }) => tags))].sort()

export type ColorOfTagInput = { readonly tag: TagName; readonly colors: TagColors }

/** The colour picked for the tag, or else the one of its name. */
export const colorOfTag = ({ tag, colors }: ColorOfTagInput): TagColor => colors[tag] ?? colorOfName(tag)

/** The same name has the same colour, in every browser and every session. */
export const colorOfName = (tag: TagName): TagColor => tagColorAt(hashOf(tag) % tagColors.length)

export type TagChange = { readonly add: readonly TagName[]; readonly remove: readonly TagName[] }

export type RetaggedInput = TagChange & { readonly tags: readonly TagName[] }

/** The tags with some taken off and some put on, each once, in the order they came. */
export const retagged = ({ tags, add, remove }: RetaggedInput): readonly TagName[] => {
  const kept = tags.filter((tag) => !remove.includes(tag))
  return [...new Set([...kept, ...add])]
}

export type TagRenamingInput = {
  readonly library: readonly Fragment[]
  readonly colors: TagColors
  /** The collections whose filters name the tag ask for the new name instead. */
  readonly collections: readonly Collection[]
  readonly from: TagName
  readonly to: TagName
  readonly at: string
}

/**
 * Renaming a tag is changing it on every fragment that has it, and in every
 * collection that asks for it, in one step: the facts share their moment, so
 * one Undo takes them all back. A colour picked for the old name goes with it,
 * unless the new name has its own. No facts when nothing changes.
 */
export const tagRenaming = ({ library, colors, collections, from, to, at }: TagRenamingInput): readonly Fact[] => {
  if (from === to) return []
  const fragmentIds: readonly FragmentId[] = library.filter(({ tags }) => tags.includes(from)).map(({ id }) => id)
  const refiled = collections.flatMap(({ name, filter }): readonly Fact[] => {
    const renamed = tagRenamedInFilter({ filter, from, to })
    return renamed === filter ? [] : [{ type: 'filter_saved', at, name, filter: renamed }]
  })
  if (fragmentIds.length === 0 && refiled.length === 0) return []
  const picked = colors[from]
  const keepColor = picked !== undefined && colors[to] === undefined
  return [
    ...(fragmentIds.length > 0 ? [{ type: 'fragment_tags_changed', at, fragmentIds, add: [to], remove: [from] } as const] : []),
    ...(keepColor ? [{ type: 'tag_styled', at, tag: to, color: picked } as const] : []),
    ...refiled,
  ]
}

// --- one level down ------------------------------------------------------------------------

const tagColorAt = (index: number): TagColor => tagColors[index] ?? 1

// FNV-1a over the UTF-16 units of the name: small, stable, spreads short names well.
const hashOf = (text: string): number => {
  let hash = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash
}
