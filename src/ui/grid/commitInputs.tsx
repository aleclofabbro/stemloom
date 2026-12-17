// Inputs that speak when the user is done with them (Enter, or leaving the
// field), not at every keystroke: each commit becomes a fact in the history.
// Escape puts back what the field showed, and leaves it.

import type { TargetedKeyboardEvent } from 'preact'

type KeyInput = {
  readonly event: TargetedKeyboardEvent<HTMLInputElement>
  readonly value: string
  /** Reads what was typed, puts back what the field showed, and commits what changed. */
  readonly commit: (field: HTMLInputElement) => void
}

// Enter commits by itself: the browser's own change on Enter does not come in
// every case (a number field, a key sent without its keypress). Escape puts
// back before leaving: the field then has nothing new to commit.
const commitOrRevert = ({ event, value, commit }: KeyInput): void => {
  if (event.key === 'Enter') {
    event.preventDefault()
    commit(event.currentTarget)
  }
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.currentTarget.value = value
  event.currentTarget.blur()
}

type CommitTextProps = {
  readonly value: string
  readonly label: string
  readonly class: string
  readonly onCommit: (value: string) => void
}

/** A name; left blank, it goes back to what it was. */
export const CommitText = ({ value, label, class: className, onCommit }: CommitTextProps) => {
  const commit = (field: HTMLInputElement) => {
    const typed = field.value.trim()
    field.value = value
    if (typed !== '' && typed !== value) onCommit(typed)
  }
  return (
    <input
      class={className}
      type="text"
      aria-label={label}
      title={value}
      value={value}
      onKeyDown={(event) => {
        commitOrRevert({ event, value, commit })
      }}
      onChange={(event) => {
        commit(event.currentTarget)
      }}
    />
  )
}

type CommitNumberProps = {
  readonly value: number
  readonly label: string
  readonly min: number
  readonly max: number
  readonly step: number
  readonly onCommit: (value: number) => void
}

/**
 * A number in tabular figures; what is not a number goes back to what it was.
 * The limits guide the browser's stepper: the song itself refuses a value out of range.
 */
export const CommitNumber = ({ value, label, min, max, step, onCommit }: CommitNumberProps) => {
  const commit = (field: HTMLInputElement) => {
    const text = field.value
    const typed = Number(text)
    // The field shows the song: it changes when the edit is recorded.
    field.value = String(value)
    if (text.trim() !== '' && Number.isFinite(typed) && typed !== value) onCommit(typed)
  }
  return (
    <input
      class="input input--inline input--number numeric"
      type="number"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      onKeyDown={(event) => {
        commitOrRevert({ event, value: String(value), commit })
      }}
      onChange={(event) => {
        commit(event.currentTarget)
      }}
    />
  )
}
