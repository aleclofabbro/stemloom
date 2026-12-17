// What the generator said of a section, offered under its row: its genres as
// tags to put on, and its title as a name, each with one press. Nothing is
// applied until pressed; once taken, a proposal leaves the line.

import { proposedNameOf, proposedTagsOf } from '../../domain/generatorDescription.ts'
import type { Fragment } from '../../domain/fragment.ts'
import type { TagName } from '../../domain/tags.ts'

type GeneratorProposalsProps = {
  readonly fragment: Fragment
  readonly onTag: (tag: TagName) => void
  readonly onName: (name: string) => void
}

export const GeneratorProposals = ({ fragment, onTag, onName }: GeneratorProposalsProps) => {
  const description = fragment.generatorDescription
  const tags = proposedTagsOf({ description, genre: fragment.metadata.genre, tags: fragment.tags })
  const name = proposedNameOf({ description, name: fragment.name })
  if (description === undefined || (tags.length === 0 && name === undefined)) return null
  return (
    <div class="fragment__proposals" title={description.description === '' ? undefined : `The generator says: ${description.description}`}>
      <span class="meta">Generator says</span>
      {tags.map((tag) => (
        <button
          key={tag}
          type="button"
          class="proposal"
          aria-label={`Tag ${fragment.name} ${tag}`}
          title={`Put the tag “${tag}” on it`}
          onClick={() => {
            onTag(tag)
          }}
        >
          + {tag}
        </button>
      ))}
      {name === undefined ? null : (
        <button
          type="button"
          class="proposal"
          aria-label={`Rename ${fragment.name} to ${name}`}
          title={`Rename it “${name}”`}
          onClick={() => {
            onName(name)
          }}
        >
          “{name}”
        </button>
      )}
    </div>
  )
}
