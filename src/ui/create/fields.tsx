// Labelled fields of the brief forms.

import { allKeys, declaredKey, keyName, unknownKey } from '../../domain/key.ts'
import { keyOfName } from '../format.ts'
import { KeyPicker } from '../library/KeyPicker.tsx'

type TextFieldProps = {
  readonly label: string
  readonly value: string
  readonly onInput: (value: string) => void
  readonly placeholder?: string
}

export const TextField = ({ label, value, onInput, placeholder }: TextFieldProps) => (
  <label class="field">
    <span class="field__label">{label}</span>
    <input
      class="input"
      type="text"
      placeholder={placeholder}
      value={value}
      onInput={(event) => {
        onInput(event.currentTarget.value)
      }}
    />
  </label>
)

type NumberFieldProps = {
  readonly label: string
  /** As typed: blank is "not said". */
  readonly value: string
  readonly onInput: (value: string) => void
  readonly min?: number
  readonly max?: number
}

/** Tempo, seconds: in tabular figures. */
export const NumberField = ({ label, value, onInput, min, max }: NumberFieldProps) => (
  <label class="field">
    <span class="field__label">{label}</span>
    <input
      class="input numeric"
      type="number"
      min={min}
      max={max}
      value={value}
      onInput={(event) => {
        onInput(event.currentTarget.value)
      }}
    />
  </label>
)

type KeyFieldProps = {
  /** A short key name, "Am"; empty for none. */
  readonly value: string
  readonly onChange: (value: string) => void
}

export const KeyField = ({ value, onChange }: KeyFieldProps) => {
  const key = keyOfName({ name: value, keys: allKeys })
  return (
    <label class="field">
      <span class="field__label">Key</span>
      <KeyPicker
        value={key === undefined ? unknownKey : declaredKey(key)}
        label="Key"
        noneText="Any"
        size="field"
        onChange={(picked) => {
          onChange(picked.type === 'declared' ? keyName(picked.key) : '')
        }}
      />
    </label>
  )
}
