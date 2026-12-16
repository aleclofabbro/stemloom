// While rows are being selected: how many are, all or none of those in view,
// and a tag to put on them or take off them, all at once, as one step.

import { useState } from 'preact/hooks'
import { tagNamed, type TagChange } from '../../domain/tags.ts'
import { tagSuggestionsId } from './TagControls.tsx'

type SelectionBarProps = {
  /** How many of the rows in view are selected. */
  readonly selected: number
  readonly shown: number
  readonly onAll: () => void
  readonly onNone: () => void
  readonly onChange: (change: TagChange) => void
  readonly onDone: () => void
}

export const SelectionBar = ({ selected, shown, onAll, onNone, onChange, onDone }: SelectionBarProps) => {
  const [typed, setTyped] = useState('')
  const tag = tagNamed(typed)
  const unusable = tag === undefined || selected === 0
  const change = (each: TagChange) => {
    onChange(each)
    setTyped('')
  }
  return (
    <div class="selection-bar" role="group" aria-label="Selected fragments">
      <span class="selection-bar__count numeric" role="status">
        {selected} of {shown} selected
      </span>
      <button type="button" class="button button--small" disabled={selected === shown} onClick={onAll}>
        All
      </button>
      <button type="button" class="button button--small" disabled={selected === 0} onClick={onNone}>
        None
      </button>
      <span class="selection-bar__tag">
        <input
          class="input input--small"
          type="text"
          list={tagSuggestionsId}
          aria-label="Tag for the selected fragments"
          placeholder="Tag the selected"
          value={typed}
          onInput={(event) => {
            setTyped(event.currentTarget.value)
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' || unusable) return
            event.preventDefault()
            change({ add: [tag], remove: [] })
          }}
        />
        <button
          type="button"
          class="button button--tonal button--small"
          disabled={unusable}
          title="Put the tag on every selected fragment"
          onClick={() => {
            if (tag !== undefined) change({ add: [tag], remove: [] })
          }}
        >
          Tag
        </button>
        <button
          type="button"
          class="button button--small"
          disabled={unusable}
          title="Take the tag off every selected fragment"
          onClick={() => {
            if (tag !== undefined) change({ add: [], remove: [tag] })
          }}
        >
          Untag
        </button>
      </span>
      <button type="button" class="button button--soft button--small" onClick={onDone}>
        Done
      </button>
    </div>
  )
}
