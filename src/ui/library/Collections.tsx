// Collections at the head of the library: filters saved under a name, one
// press away. Pressing one fills the filters in; the one they match is
// pressed. A filter not saved yet can be saved under a name typed here, and a
// collection removed: both are steps, which Undo takes back.

import { useLayoutEffect, useRef, useState } from 'preact/hooks'
import { isEqual } from 'radashi'
import { collectionNamed, type Collection } from '../../domain/collections.ts'
import type { LibraryFilter } from '../../domain/library.ts'
import { filterSummaryOf } from './filterForm.ts'

type CollectionsProps = {
  readonly collections: readonly Collection[]
  /** The filter of the library as it is now. */
  readonly filter: LibraryFilter
  readonly onOpen: (collection: Collection) => void
  readonly onSave: (collection: Collection) => void
  readonly onRemove: (name: string) => void
}

export const Collections = ({ collections, filter, onOpen, onSave, onRemove }: CollectionsProps) => {
  const [naming, setNaming] = useState(false)
  const filtering = Object.keys(filter).length > 0
  const saved = collections.some((collection) => isEqual(collection.filter, filter))
  if (collections.length === 0 && !filtering) return null
  return (
    <div class="collections" role="group" aria-label="Collections: filters saved under a name">
      {collections.map((collection) => {
        const pressed = isEqual(collection.filter, filter)
        return (
          <span key={collection.name} class={`collection${pressed ? ' is-pressed' : ''}`}>
            <button
              type="button"
              class="collection__open"
              aria-pressed={pressed}
              title={filterSummaryOf(collection.filter).join(' · ') || 'Everything'}
              onClick={() => {
                onOpen(collection)
              }}
            >
              {collection.name}
            </button>
            <button
              type="button"
              class="collection__remove"
              aria-label={`Remove the collection ${collection.name}`}
              title="Remove the collection: its fragments stay"
              onClick={() => {
                onRemove(collection.name)
              }}
            >
              ×
            </button>
          </span>
        )
      })}
      {naming ? (
        <CollectionNameField
          taken={collections.map(({ name }) => name)}
          onName={(name) => {
            onSave({ name, filter })
            setNaming(false)
          }}
          onCancel={() => {
            setNaming(false)
          }}
        />
      ) : filtering && !saved ? (
        <button
          type="button"
          class="button button--small collections__save"
          title="Keep these filters under a name, to come back to them"
          onClick={() => {
            setNaming(true)
          }}
        >
          Save as collection
        </button>
      ) : null}
    </div>
  )
}

type CollectionNameFieldProps = {
  readonly taken: readonly string[]
  readonly onName: (name: string) => void
  readonly onCancel: () => void
}

const CollectionNameField = ({ taken, onName, onCancel }: CollectionNameFieldProps) => {
  const [text, setText] = useState('')
  // Typed straight away: the button that opened it is gone. Focused as it is
  // put on the page, not after the next paint: keys pressed meanwhile would be lost.
  const input = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    input.current?.focus()
  }, [])
  const name = collectionNamed(text)
  const replaces = name !== undefined && taken.includes(name)
  return (
    <form
      class="collections__name"
      onSubmit={(event) => {
        event.preventDefault()
        if (name !== undefined) onName(name)
      }}
    >
      <input
        class="input input--small"
        aria-label="Name of the collection"
        placeholder="Name"
        ref={input}
        value={text}
        onInput={(event) => {
          setText(event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          event.stopPropagation()
          onCancel()
        }}
      />
      <button type="submit" class="button button--small button--tonal" disabled={name === undefined}>
        {replaces ? 'Replace' : 'Save'}
      </button>
      <button type="button" class="button button--small" onClick={onCancel}>
        Cancel
      </button>
    </form>
  )
}
