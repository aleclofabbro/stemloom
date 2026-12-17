// Tags in the library: a chip for each, a coloured dot and the name (the
// colour is never the only sign), the editor that opens in a row, and the
// suggestions every tag field completes from.

import { useRef, useState } from 'preact/hooks'
import {
  colorOfTag,
  groupedTags,
  tagColors,
  tagNamed,
  type TagChange,
  type TagColor,
  type TagColors,
  type TagName,
} from '../../domain/tags.ts'

/** The id of the datalist that suggests the tags of the library; the library renders it once. */
export const tagSuggestionsId = 'tag-suggestions'

/** What a row needs to know of the tags of the whole library, and what it can do to them. */
export type TagContext = {
  /** Every tag of the library, for completion. */
  readonly all: readonly TagName[]
  readonly colors: TagColors
  /** How many fragments have the tag: what a rename changes. */
  readonly uses: (tag: TagName) => number
  readonly style: (input: { readonly tag: TagName; readonly color: TagColor }) => void
  readonly rename: (input: { readonly from: TagName; readonly to: TagName }) => void
}

type TagChipProps = { readonly tag: TagName; readonly colors: TagColors }

export const TagChip = ({ tag, colors }: TagChipProps) => (
  <span class="tag">
    <TagDot color={colorOfTag({ tag, colors })} />
    <span class="tag__name">{tag}</span>
  </span>
)

const TagDot = ({ color }: { readonly color: TagColor }) => <span class={`tag__dot tag__dot--${String(color)}`} aria-hidden="true" />

type TagLineProps = {
  readonly name: string
  readonly tags: readonly TagName[]
  readonly colors: TagColors
  readonly open: boolean
  readonly onToggle: () => void
}

/** The tags of a row, under its line of figures: pressed, it opens their editor. */
export const TagLine = ({ name, tags, colors, open, onToggle }: TagLineProps) => (
  <button
    type="button"
    class="fragment__tags"
    aria-expanded={open}
    aria-label={`Tags of ${name}: ${tags.join(', ')}. ${open ? 'Close' : 'Edit'} the tags.`}
    title={open ? 'Close the tags' : 'Edit the tags'}
    onClick={onToggle}
  >
    {tags.map((tag) => (
      <TagChip key={tag} tag={tag} colors={colors} />
    ))}
  </button>
)

type TagSuggestionsProps = { readonly tags: readonly TagName[] }

/** Grouped tags side by side: "pack/…" together, after the ungrouped. */
export const TagSuggestions = ({ tags }: TagSuggestionsProps) => (
  <datalist id={tagSuggestionsId}>
    {groupedTags(tags).flatMap(({ tags: inGroup }) => inGroup.map((tag) => <option key={tag} value={tag} />))}
  </datalist>
)

type TagFieldProps = {
  readonly label: string
  readonly onTag: (tag: TagName) => void
  readonly onEscape?: () => void
}

/** Type a tag, or pick one of the library's: Enter puts it on. */
export const TagField = ({ label, onTag, onEscape }: TagFieldProps) => {
  const [typed, setTyped] = useState('')
  const tag = tagNamed(typed)
  const submit = () => {
    if (tag === undefined) return
    onTag(tag)
    setTyped('')
  }
  return (
    <span class="tag-field">
      <input
        class="input input--small tag-field__input"
        type="text"
        list={tagSuggestionsId}
        aria-label={label}
        placeholder="Tag, or group/tag"
        value={typed}
        onInput={(event) => {
          setTyped(event.currentTarget.value)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            submit()
          }
          if (event.key === 'Escape' && onEscape !== undefined) {
            event.preventDefault()
            event.stopPropagation()
            onEscape()
          }
        }}
      />
      <button type="button" class="button button--tonal button--small" disabled={tag === undefined} onClick={submit}>
        Add
      </button>
    </span>
  )
}

type TagEditorProps = {
  /** The fragment's name. */
  readonly name: string
  readonly tags: readonly TagName[]
  readonly context: TagContext
  readonly onChange: (change: TagChange) => void
  readonly onClose: () => void
}

/** What is open for one of the tags: nothing, its colours, or a field for its new name. */
type TagOpen =
  | { readonly type: 'none' }
  | { readonly type: 'colors'; readonly tag: TagName }
  | { readonly type: 'renaming'; readonly tag: TagName }

/** The tags of a fragment, in its row: put one on, take one off, pick its colour, rename it everywhere. */
export const TagEditor = ({ name, tags, context, onChange, onClose }: TagEditorProps) => {
  const [open, setOpen] = useState<TagOpen>({ type: 'none' })
  const closeTag = () => {
    setOpen({ type: 'none' })
  }
  return (
    <div class="fragment__panel tag-editor" role="group" aria-label={`Tags of ${name}`}>
      {tags.length === 0 ? (
        <p class="hint">No tags yet. A slash groups them: pack/lofi, mood/dark.</p>
      ) : (
        <ul class="tag-editor__list">
          {tags.map((tag) => (
            <li key={tag} class="tag-editor__item">
              {open.type === 'renaming' && open.tag === tag ? (
                <TagRenameField
                  tag={tag}
                  uses={context.uses(tag)}
                  onDone={(to) => {
                    closeTag()
                    if (to !== undefined) context.rename({ from: tag, to })
                  }}
                />
              ) : (
                <TagChip tag={tag} colors={context.colors} />
              )}
              <span class="tag-editor__actions">
                <button
                  type="button"
                  class="button button--small"
                  aria-expanded={open.type === 'colors' && open.tag === tag}
                  aria-label={`Colour of ${tag}`}
                  onClick={() => {
                    setOpen(open.type === 'colors' && open.tag === tag ? { type: 'none' } : { type: 'colors', tag })
                  }}
                >
                  Colour
                </button>
                <button
                  type="button"
                  class="button button--small"
                  aria-label={`Rename ${tag} everywhere`}
                  title={`Rename it on every fragment that has it (${String(context.uses(tag))})`}
                  onClick={() => {
                    setOpen({ type: 'renaming', tag })
                  }}
                >
                  Rename
                </button>
                <button
                  type="button"
                  class="button button--small"
                  aria-label={`Take ${tag} off ${name}`}
                  title="Take it off this fragment"
                  onClick={(event) => {
                    // The button goes with its tag: the focus goes to the field, not nowhere.
                    const field = event.currentTarget.closest('.tag-editor')?.querySelector<HTMLElement>('.tag-field__input')
                    onChange({ add: [], remove: [tag] })
                    field?.focus()
                  }}
                >
                  <span aria-hidden="true">×</span>
                </button>
              </span>
              {open.type === 'colors' && open.tag === tag ? (
                <TagColorPicker
                  tag={tag}
                  color={colorOfTag({ tag, colors: context.colors })}
                  onPick={(color) => {
                    context.style({ tag, color })
                  }}
                />
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <span class="fragment__panel-actions tag-editor__add">
        <TagField
          label={`Add a tag to ${name}`}
          onTag={(tag) => {
            if (!tags.includes(tag)) onChange({ add: [tag], remove: [] })
          }}
          onEscape={onClose}
        />
        <button type="button" class="button button--soft button--small" onClick={onClose}>
          Done
        </button>
      </span>
    </div>
  )
}

type TagColorPickerProps = { readonly tag: TagName; readonly color: TagColor; readonly onPick: (color: TagColor) => void }

/** The palette as radio buttons: arrows move through it, each swatch says its place. */
const TagColorPicker = ({ tag, color, onPick }: TagColorPickerProps) => (
  <fieldset class="tag-colors">
    <legend class="visually-hidden">Colour of {tag}</legend>
    {tagColors.map((each) => (
      <label key={each} class="tag-colors__swatch" title={`Colour ${String(each)} of ${String(tagColors.length)}`}>
        <input
          type="radio"
          class="visually-hidden"
          name={`tag-color-${tag}`}
          checked={each === color}
          aria-label={`Colour ${String(each)} of ${String(tagColors.length)}`}
          onChange={() => {
            onPick(each)
          }}
        />
        <TagDot color={each} />
      </label>
    ))}
  </fieldset>
)

type TagRenameFieldProps = {
  readonly tag: TagName
  readonly uses: number
  /** The new name, or undefined when nothing changes: blank, the same, or Escape. */
  readonly onDone: (to: TagName | undefined) => void
}

const TagRenameField = ({ tag, uses, onDone }: TagRenameFieldProps) => {
  // Done once: Enter or Escape closes the field, and the blur of its leaving
  // the page must not rename again (nor rename after an Escape).
  const finished = useRef(false)
  const done = (typed: string) => {
    if (finished.current) return
    finished.current = true
    const to = tagNamed(typed)
    onDone(to === tag ? undefined : to)
  }
  return (
    <input
      class="input input--small tag-editor__rename"
      type="text"
      list={tagSuggestionsId}
      aria-label={`New name for ${tag}, on ${String(uses)} ${uses === 1 ? 'fragment' : 'fragments'}`}
      defaultValue={tag}
      ref={(input) => {
        if (input !== null && document.activeElement !== input) input.select()
      }}
      onBlur={(event) => {
        done(event.currentTarget.value)
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') done(event.currentTarget.value)
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        if (finished.current) return
        finished.current = true
        onDone(undefined)
      }}
    />
  )
}
